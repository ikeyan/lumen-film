struct Settings {rgb:vec3f,power:f32, size:vec2f, span:i32, axis:i32, medium:f32, pixelArea:f32, radius:f32, hdr:f32, halfAngle:f32, eyeY:f32, eyeZ:f32, diffuse:f32, view:vec4f, phaseMax:f32}
@group(0) @binding(0) var<uniform> s:Settings;
@group(0) @binding(1) var<storage,read> film:array<vec2f>;
@group(0) @binding(2) var<storage,read_write> rays:array<atomic<u32>>;
@group(0) @binding(3) var<storage,read_write> tree:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> glow:array<f32>;
fn sampleFilm(uv:vec2f)->vec2f{
 let pos=clamp(uv*383.,vec2f(0.),vec2f(382.999));
 let i=u32(pos.x)+u32(pos.y)*384;
 let f=fract(pos);
 return mix(mix(film[i],film[i+1],f.x),mix(film[i+384],film[i+385],f.x),f.y);
}
@group(0) @binding(9) var<storage,read> surface:array<vec4f>;
fn geometry(uv:vec2f)->vec4f{
 let pos=clamp(uv*383.,vec2f(0.),vec2f(382.999));
 let i=u32(pos.x)+u32(pos.y)*384;
 let f=fract(pos);
 return mix(mix(surface[i],surface[i+1],f.x),mix(surface[i+384],surface[i+385],f.x),f.y);
}
override concentration:f32;
override slopeZ:f32;
override modeLoss:f32;
override highFraction:f32;
fn phase(c:f32)->f32{
 return 2.*concentration*exp(concentration*(c-1.))/(1.-exp(-2.*concentration));
}
@compute @workgroup_size(64)
fn trace(@builtin(global_invocation_id) id:vec3u){
 let t=(f32(id.x)+.5)/2048.-1.;
 let offset=((f32((id.x*251u)%4096u)+.5)/4096.-.5)*.012;
 var pos=vec2f(.5)+.497*vec2f(cos(.37),-sin(.37))+offset*vec2f(sin(.37),cos(.37));
 var dir=-vec2f(cos(t*s.halfAngle-.37),sin(t*s.halfAngle-.37));
 var flux=524288.*exp(-2.35*t*t);
 for(var step=0;step<2304;step++){
 let m=sampleFilm(pos);
 let g=geometry(pos);
 let grad=vec2f(g.x,m.x);
 dir=normalize(dir+(grad-dot(grad,dir)*dir)/1536.);
 flux*=exp(-(m.y+g.y)/1536.);
 let p=pos*vec2f(1536,1024);
 let i=i32(p.x)+i32(p.y)*1536;
 let high=highFraction*exp(-modeLoss*f32(step)/1536.);
 let c=dir.y*s.eyeY;
 let a=c*sqrt(1.-slopeZ*slopeZ);
 let b=slopeZ*s.eyeZ;
 let total=flux*(1.-highFraction+high);
 // Second plane stores the angular integral for the camera only.
 let signal=flux*((1.-highFraction)*phase(c)+.5*high*(phase(a+b)+phase(a-b)))/s.phaseMax;
 atomicAdd(&rays[i],u32(total*(1.-fract(p.y))));
 atomicAdd(&rays[i+1536],u32(total*fract(p.y)));
 atomicAdd(&rays[i+1572864],u32(signal*(1.-fract(p.y))));
 atomicAdd(&rays[i+1574400],u32(signal*fract(p.y)));
 pos+=dir/1536.;
 if(distance(pos,vec2f(.5))>=.5||any(pos>=vec2f(1.,.999))){break;}
 }
}
// One slab per dyadic length, row contiguous. Out-of-domain paths are black.
fn slot(l:i32,b:i32,r:i32,y:i32)->i32{
 return firstTrailingBit(l)*49152+128*(b*(2*l+1)+r+l)+y;
}
fn getRay(l:i32,b:i32,r:i32,y:i32)->vec4f{
 if(abs(r)>l||y<0||y>=128){return vec4f(0.);}
 return tree[slot(l,b,r,y)];
}
fn cell(x:i32,y:i32)->vec2i{return select(vec2i(x,y),vec2i(y,x),s.axis==1);}
@compute @workgroup_size(128)
fn up(@builtin(global_invocation_id) id:vec3u){
 let l=s.span;let b=i32(id.y);let y=i32(id.x);let r=i32(id.z)-l;
 let k=slot(l,b,r,y);
 if(l==1){
 let p=cell(b,y);
 if(distance(vec2f(p)+.5,vec2f(64.))>=64.){tree[k]=vec4f(0.);return;}
 var sum=0.;
 for(var j=0;j<8;j++){for(var i=0;i<12;i++){
 sum+=f32(atomicLoad(&rays[(p.y*8+j)*1536+p.x*12+i]));
 }}
 let m=sampleFilm((vec2f(p)+.5)/128.).y;
 let loss=geometry((vec2f(p)+.5)/128.).y;
 let trans=exp(-(m+loss)/128.);
 // Isotropic plane projection of the internally trapped fraction per radian.
 let e=sum/(96.*2097152.)*(1.-trans)*m/max(1e-8,m+loss)*sqrt(1.-1./(1.333*1.333))/6.2831853;
 tree[k]=vec4f(e,e,trans,0.);return;
 }
 let h=l/2;
 var acc=vec3f(0.);
 for(var a=r>>1u;a<=((r+1)>>1u);a++){
 let left=getRay(h,2*b,a,y);
 let right=getRay(h,2*b+1,r-a,y+a);
 acc+=vec3f(right.x+left.x*right.z,left.y+right.y*left.z,left.z*right.z);
 }
 tree[k]=vec4f(acc*select(1.,.5,(r&1)!=0),0.);
}
@group(0) @binding(7) var<storage,read_write> adj:array<vec2f>;
// Transpose weights propagate incident light to both children.
@compute @workgroup_size(128)
fn down(@builtin(global_invocation_id) id:vec3u){
 let l=s.span;let b=i32(id.y);let y=i32(id.x);let a=i32(id.z)-l;
 var inc=vec2f(0.);
 for(var d=-1;d<=1;d++){
 let r=2*a+d;
 if(abs(r)>2*l||abs(a+d)>l){continue;}
 let odd=(b&1)==1;
 let row=select(y,y-a-d,odd);
 let parent=slot(2*l,b/2,r,row);
 let m=select(vec2f(0.),adj[parent],row>=0&&row<128);
 let cone=1./(f32(2*l)*(1.+pow(abs(f32(r)/f32(2*l)),2.)));
 let q=getRay(l,b^1,a+d,select(y+a,row,odd));
 let weight=select(.5,1.,d==0);
 inc+=weight*select(vec2f(m.x,q.y*cone+q.z*m.y),vec2f(q.x*cone+q.z*m.x,m.y),odd);
 }
 adj[slot(l,b,a,y)]=inc;
}
@compute @workgroup_size(128)
fn collect(@builtin(global_invocation_id) id:vec3u){
 let x=i32(id.y);let y=i32(id.x);let p=cell(x,y);
 var sum=vec2f(0.);
 for(var r=-1;r<=1;r++){sum+=adj[slot(1,x,r,y)];}
 glow[p.x+p.y*128]+=sum.x+sum.y;
}
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
 return vec4f(f32(i&1)*4.-1.,f32(i>>1u)*4.-1.,0.,1.);
}
@group(0) @binding(5) var<storage,read> density:array<u32>;
@group(0) @binding(6) var<storage,read> halo:array<f32>;
fn beam(i:i32)->f32{return f32(density[clamp(i,0,3145727)])/2097152.;}
fn indirect(uv:vec2f)->f32{
 let h=clamp(uv*128.-.5,vec2f(0.),vec2f(126.999));
 let k=i32(h.x)+128*i32(h.y);
 return mix(mix(halo[k],halo[k+1],fract(h.x)),mix(halo[k+128],halo[k+129],fract(h.x)),fract(h.y));
}

// Resolve sub-grid scatterers only after both reciprocal sweeps.
@group(0) @binding(8) var<storage,read> particles:array<vec4f>;
struct Spot {
 @builtin(position) position:vec4f,
 @location(0) local:vec2f,
 @location(1) energy:f32,
}
fn directAt(uv:vec2f,offset:i32)->f32{
 let pos=min(uv*vec2f(1536,1024),vec2f(1534.99,1022.99));
 let f=fract(pos);
 let i=offset+i32(pos.x)+1536*i32(pos.y);
 let direct=mix(mix(beam(i),beam(i+1),f.x),mix(beam(i+1536),beam(i+1537),f.x),f.y);
 return direct;
}

// One camera signal: plane fluence times differential scattering strength.
// The common 1/(4 pi) normalization is absorbed into the exposure reference.
@fragment fn fs(@builtin(position) coord:vec4f)->@location(0) f32{
 let flat=s.view.xy+coord.xy/s.size*s.view.zw;
 if(distance(flat,vec2f(.5))>=.5){return 0.;}
 let uv=flat+geometry(flat).zw;
 if(any(uv<vec2f(0.))||any(uv>=vec2f(1.))){return 0.;}
 let ambient=indirect(uv);
 let signal=s.phaseMax*directAt(uv,1572864)+s.diffuse*ambient;
 return signal*s.medium+(directAt(uv,0)+ambient)*geometry(uv).y;
}
@vertex fn spotVS(@builtin(vertex_index) vertex:u32,@builtin(instance_index) instance:u32)->Spot{
 let p=particles[instance];
 let energy=(directAt(p.xy,0)+indirect(p.xy))*p.z/s.pixelArea;
 let corner=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),
                           vec2f(1,-1),vec2f(1,1),vec2f(-1,1))[vertex];
 let radius=s.radius;
 let screen=p.xy-geometry(p.xy).zw;
 let uv=(p.xy-geometry(screen).zw-s.view.xy)/s.view.zw+corner*4.*radius/s.size;
 return Spot(vec4f((uv*2.-1.)*vec2f(1,-1),0.,1.),corner*4.,energy);
}
@fragment fn spotFS(in:Spot)->@location(0) f32{
 let r=dot(in.local,in.local);
 return in.energy*exp(-.5*r)/(6.2831853*s.radius*s.radius);
}

@group(0) @binding(10) var sensor:texture_2d<f32>;
@fragment fn display(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let signal=textureLoad(sensor,vec2i(pos.xy),0).r;
 let linear=s.rgb*max(0.,signal*s.power-.001);
 let peak=select(1.,4.,s.hdr>0.);
 let mapped=peak*(1.-exp(-linear/peak));
 let encoded=select(12.92*mapped,1.055*pow(mapped,vec3f(1./2.4))-.055,mapped>vec3f(.0031308));
 return vec4f(encoded,1.);
}
