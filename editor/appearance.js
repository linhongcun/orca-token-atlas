// Keep the host scheme separate from the user's choice. A delayed theme event
// (including the initial Orca handshake) must never override a pinned mode.
const valid=mode=>['auto','light','dark'].includes(mode);
export function appearanceController({scheme,paint,save,onError}){
  let host=scheme==='dark'?'dark':'light',chosen='auto',confirmed='auto',pending=0;
  function update(){
    paint(chosen,chosen==='auto'?host:chosen);
  }
  update();
  return {
    hostChanged(value){
      if(value!=='dark'&&value!=='light')return;
      host=value;
      if(chosen==='auto')update();
    },
    received(mode){
      if(!valid(mode))return;
      confirmed=mode;
      if(!pending&&chosen!==mode){chosen=mode;update()}
    },
    async choose(mode){
      if(!valid(mode)||chosen===mode)return;
      chosen=mode;update();
      if(!save)return;
      // The worker serializes writes. Keep the final click visible throughout
      // a burst of changes even if earlier acknowledgments arrive meanwhile.
      pending++;
      let failed=false;
      try{
        const reply=await save(mode);
        if(!reply?.ok||reply.appearance!==mode)throw Error('appearance');
        confirmed=mode;
      }catch{failed=true}
      if(!--pending&&failed){chosen=confirmed;update();onError()}
    }
  };
}
