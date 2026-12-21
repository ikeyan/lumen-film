import {
  observation,
  directPhase,
  kappa,
  highZ,
  loss,
  fraction,
} from "./scattering";
import { observerY, view } from "./camera";
import code from "./optics.wgsl?raw";
import {
  opticalDepth,
  state,
  halfAngle,
  lengthUM,
  spotRadius,
  color,
  N,
  shape,
  points,
  count,
} from "./film";
export async function gpu(canvas: HTMLCanvasElement) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter || adapter.info?.isFallbackAdapter)
    throw Error("Using CPU renderer");
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext("webgpu")!;
  let hdr = false;
  if (matchMedia("(dynamic-range: high)").matches && ctx.getConfiguration) {
    device.pushErrorScope("validation");
    try {
      ctx.configure({
        device,
        format: "rgba16float",
        colorSpace: "display-p3",
        toneMapping: { mode: "extended" },
      });
      hdr = ctx.getConfiguration()?.toneMapping?.mode === "extended";
    } catch {
      hdr = false;
    }
    if (await device.popErrorScope()) hdr = false;
  }
  const format = hdr ? "rgba16float" : navigator.gpu.getPreferredCanvasFormat();
  if (!hdr) ctx.configure({ device, format });
  canvas.dataset.output = hdr ? "HDR" : "SDR";
  let lost = false;
  device.lost.then(() => {
    lost = true;
  });
  device.pushErrorScope("validation");
  const module = device.createShaderModule({ code });
  const storage = (size: number) =>
    device.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  const particles = storage(points.byteLength),
    surface = storage(shape.byteLength);
  const film = storage(N * N * 8),
    rays = storage(1536 * 1024 * 8),
    tree = storage(49152 * 8 * 16),
    glow = storage(128 * 128 * 4),
    adj = storage(49152 * 8 * 8);
  const uniform = (span = 0, axis = 0) => {
    const b = device.createBuffer({
      size: 96,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 24, new Int32Array([span, axis]));
    return b;
  };
  const settings = uniform();
  function group(
    p: GPUComputePipeline | GPURenderPipeline,
    indices: number[],
    u = settings,
  ) {
    return device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: indices.map((binding) => ({
        binding,
        resource: {
          buffer: [
            u,
            film,
            rays,
            tree,
            glow,
            rays,
            glow,
            adj,
            particles,
            surface,
          ][binding],
        },
      })),
    });
  }
  const passes: ((p: GPUComputePassEncoder) => void)[] = [];
  function kernel(entryPoint: string, indices: number[]) {
    const pipeline = device.createComputePipeline({
      layout: "auto",
      compute: {
        module,
        entryPoint,
        constants:
          entryPoint === "trace"
            ? {
                concentration: kappa,
                slopeZ: highZ,
                modeLoss: loss,
                highFraction: fraction,
              }
            : {},
      },
    });
    return (l: number, axis: number, x = 1, y = 128 / l, z = 2 * l + 1) => {
      const bind = group(
        pipeline,
        indices,
        entryPoint === "trace" ? settings : uniform(l, axis),
      );
      passes.push((p) => {
        p.setPipeline(pipeline);
        p.setBindGroup(0, bind);
        p.dispatchWorkgroups(x, y, z);
      });
    };
  }
  kernel("trace", [0, 1, 2, 9])(1, 0, 64, 1, 1);
  const up = kernel("up", [0, 1, 2, 3, 9]),
    down = kernel("down", [0, 3, 7]),
    collect = kernel("collect", [0, 4, 7]);
  for (let axis = 0; axis < 2; axis++) {
    for (let l = 1; l <= 128; l *= 2) up(l, axis);
    for (let l = 64; l >= 1; l /= 2) down(l, axis);
    collect(1, axis, 1, 128, 1);
  }
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "vs" },
    fragment: { module, entryPoint: "fs", targets: [{ format: "r16float" }] },
  });
  const bind = group(pipeline, [0, 5, 6, 9]);
  const spots = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "spotVS" },
    fragment: {
      module,
      entryPoint: "spotFS",
      targets: [
        {
          format: "r16float",
          blend: {
            color: { srcFactor: "one", dstFactor: "one", operation: "add" },
            alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
          },
        },
      ],
    },
  });
  const spotBind = group(spots, [0, 5, 6, 8, 9]);
  const present = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "vs" },
    fragment: { module, entryPoint: "display", targets: [{ format }] },
  });
  let sensor: GPUTexture, displayBind: GPUBindGroup;
  const error = await device.popErrorScope();
  if (error) throw Error(error.message);

  return async (data: Float32Array<ArrayBuffer>) => {
    const w = canvas.width,
      h = canvas.height;
    if (!sensor || sensor.width !== w || sensor.height !== h) {
      sensor?.destroy();
      sensor = device.createTexture({
        size: [w, h],
        format: "r16float",
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      displayBind = device.createBindGroup({
        layout: present.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: settings } },
          { binding: 10, resource: sensor.createView() },
        ],
      });
    }
    const eye = observation(observerY(innerWidth, innerHeight));
    device.queue.writeBuffer(
      settings,
      0,
      new Float32Array([
        ...color(),
        state.power,
        w,
        h,
        0,
        0,
        opticalDepth(),
        (lengthUM ** 2 * view.w * view.h) / (w * h),
        spotRadius(w / view.w, h / view.h),
        Number(hdr),
        halfAngle(),
        eye.y,
        eye.z,
        eye.diffuse,
        view.x,
        view.y,
        view.w,
        view.h,
        directPhase(eye, 1, fraction),
      ]),
    );
    device.queue.writeBuffer(film, 0, data);
    device.queue.writeBuffer(surface, 0, shape);
    if (count) device.queue.writeBuffer(particles, 0, points, 0, count * 4);
    const e = device.createCommandEncoder();
    e.clearBuffer(rays);
    e.clearBuffer(glow);
    const p = e.beginComputePass();
    for (const pass of passes) pass(p);
    p.end();
    const render = e.beginRenderPass({
      colorAttachments: [
        {
          view: sensor.createView(),
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    render.setPipeline(pipeline);
    render.setBindGroup(0, bind);
    render.draw(3);
    render.setPipeline(spots);
    render.setBindGroup(0, spotBind);
    render.draw(6, count);
    render.end();
    const output = e.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.getCurrentTexture().createView(),
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    output.setPipeline(present);
    output.setBindGroup(0, displayBind);
    output.draw(3);
    output.end();
    device.queue.submit([e.finish()]);
    await device.queue.onSubmittedWorkDone();
    if (lost) throw Error("WebGPU device lost");
  };
}
