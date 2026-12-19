import * as T from './three.module.js';

// Scale short changes of orientation in world space. Blending the
// absolute pose toward upright would reverse at every half revolution.
// Update with the solver clock so redraws and pauses cannot add spin.
export function makeHeadTumble(){
  const previous=new T.Quaternion(),delta=new T.Quaternion(),turn=new T.Quaternion();
  const level=new T.Quaternion(),target=new T.Quaternion(),rotation=new T.Quaternion();
  let time=0,moving=0;
  function update(head,age,percent=100){
    const dt=age-time;
    if(dt<=0)return;
    time=age;
    delta.copy(previous).invert().premultiply(head).normalize();
    previous.copy(head);
    if(percent<=0){target.identity();rotation.identity();return}
    if(delta.angleTo(level)>.9*dt)moving=age;
    // Let a resting head bob without slowly rolling the horizon away.
    // A fresh hit resumes the turn from the current view.
    const rest=T.MathUtils.smoothstep(age-moving,.14,.46);
    turn.identity().slerp(delta,Math.min(1,percent*.01)*(1-rest));
    target.premultiply(turn).normalize();
    if(rest)target.slerp(level,1-Math.exp(-4.6*dt*rest));
    rotation.slerp(target,1-Math.exp(-95*dt));
  }
  return {update,rotation};
}
