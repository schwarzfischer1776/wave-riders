// User adjustments to the completed Coast view. All coordinates here
// are relative to the moving scene, where +Z points back up the course.
import * as T from './three.module.js';
import {placeTraffic} from './models.js';

const rad=Math.PI/180;
const {abs,min,max,sin,cos,atan2}=Math;
const rider=new T.Vector3(),other=new T.Vector3(),focus=new T.Vector3(),direction=new T.Vector3();
const offset=new T.Vector3(),point=new T.Vector3(),rotation=new T.Euler(0,0,0,'YXZ');
const inverse=new T.Quaternion(),pose=new T.Quaternion();
// Keep the rocker, rails, shoulders and head inside the frame even
// when looking across the board on a narrow phone.
const markers=[
 [0,.19,-1.24],[0,.12,1.24],[-.31,0,0],[.31,0,0],[0,-.21,1.05],
 [-.24,1.42,0],[.24,1.42,0],[0,1.68,-.2],[-.83,1.1,.62],[.78,1.15,-.74]
];

// Preview an ordinary standing surfer without spawning a crash, changing
// the ride clock or writing an impact to the replay.
export function previewStrike(r){
 const o=r.traffic[0]??{x:r.x+1.3,s:r.d-.75};
 const frame=new T.Object3D();
 placeTraffic(frame,o,r.surface,r.t,r.d);
 const focus=new T.Vector3(0,.92,0).applyQuaternion(frame.quaternion).add(frame.position);
 focus.z-=frame.position.z;
 return {s:o.s,t:r.t,secondary:r.crashAge>=0,frame,
   fall:{origin:o.s,focus,chest:{position:focus}},impactDir:{x:o.x-r.x}};
}

export function adjustCamera(camera,r,weight=0,hit=null){
 if(r.offshore)return;
 const o=r.options;
 const blend=(a,b,fallback)=>(a??fallback)+((b??fallback)-(a??fallback))*weight;
 const yaw=blend(o.camYaw,o.hitYaw,0),pitch=blend(o.camPitch,o.hitPitch,0);
 const distance=blend(o.camDistance,o.hitDistance,100),zoom=blend(o.camZoom,o.hitZoom,100);
 if(!yaw&&!pitch&&distance===100&&zoom===100)return;

 const falling=r.crashAge>=0;
 if(falling){
   rider.copy(r.fall.focus);rider.z+=r.d-r.fall.origin;
   rider.y=max(r.y+.10,rider.y);
 }else rider.set(r.x,r.y+max(.1,r.deckHeight+.78),0);
 other.copy(rider);
 if(hit&&weight){
   other.copy(hit.fall.focus).lerp(hit.fall.chest.position,.68);
   other.z+=r.d-hit.fall.origin;
   other.y=max(other.y,r.surface(other.x,r.d-other.z,r.t)+.08);
   other.lerp(rider,1-weight);
 }
 // Start on the existing sight line to retain the chase's look-ahead
 // and headroom. As the view swings round, centre the new angle on the
 // rider, or on the two riders together during a strike.
 offset.subVectors(camera.position,rider);
 direction.set(0,0,-1).applyQuaternion(camera.quaternion);
 const centre=min(1,max(abs(yaw)/28,abs(pitch)/25,abs(distance-100)/35,abs(zoom-100)/40));
 focus.copy(camera.position).addScaledVector(direction,-direction.dot(offset))
   .lerp(point.copy(rider).lerp(other,.36),centre);
 const roll=rotation.setFromQuaternion(camera.quaternion,'YXZ').z;
 const radius=max(2.35,offset.length()*distance/100);
 const azimuth=atan2(offset.x,offset.z)+yaw*rad;
 const elevation=max(-12*rad,min(82*rad,atan2(offset.y,Math.hypot(offset.x,offset.z))+pitch*rad));
 offset.set(sin(azimuth)*cos(elevation),sin(elevation),cos(azimuth)*cos(elevation));
 camera.position.copy(rider).addScaledVector(offset,radius);
 // Zoom is a focal-length multiplier. Leave camera.zoom alone so the
 // next helmet, replay or boat view inherits no persistent lens state.
 const half=Math.tan(camera.fov*rad/2)*100/zoom;
 camera.fov=2*Math.atan(half)/rad;
 camera.updateProjectionMatrix();
 const width=.90*half*camera.aspect,height=.87*half;
 let extra;
 function fit(p){
   point.subVectors(p,camera.position).applyQuaternion(inverse);
   extra=max(extra,point.z+max(abs(point.x)/width,abs(point.y)/height));
 }
 pose.setFromEuler(rotation.set(r.pitch,-r.boardAngle,r.roll,'YXZ'));
 // A closer camera can need more elevation to clear a passing crest.
 // Recheck the sight line after a framing correction moves the lens.
 for(let pass=0;pass<3;pass++){
   offset.subVectors(camera.position,rider);
   let rise=offset.y;
   const steps=max(3,min(24,Math.ceil(Math.hypot(offset.x,offset.z)/.55)));
   for(let i=1;i<=steps;i++){
     const f=i/steps,level=r.surface(rider.x+f*offset.x,r.d-rider.z-f*offset.z,r.t);
     rise=max(rise,(level+.08+.60*f-rider.y)/f);
   }
   camera.position.y=rider.y+rise;
   camera.lookAt(focus);camera.rotateZ(roll);
   inverse.copy(camera.quaternion).invert();
   extra=0;fit(rider);
   if(falling){
     fit(point.copy(rider).addScalar(.34));
     fit(point.copy(rider).addScalar(-.34));
   }else for(const [x,y,z] of markers){
     const kick=z>1?r.airKick||0:0;
     point.set(x,y-.22*kick,z+.16*kick).applyQuaternion(pose);
     point.x+=r.x;point.y+=r.y+r.deckHeight;
     fit(point);
   }
   if(hit&&weight)fit(other);
   if(hit?.frame)for(const [x,y,z] of markers)
     fit(point.set(x,y,z).applyQuaternion(hit.frame.quaternion).add(hit.frame.position));
   if(extra<.001)break;
   camera.translateZ(extra+.01);
 }
}
