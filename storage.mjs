import {parseState} from './model.mjs';
export function createStore(call) {
  let state, busy=false;
  return {get state(){return state;},get busy(){return busy;},
    async load(){if(busy) throw Error('正在读写');busy=true;state=undefined;try{state=parseState(await call('storage.get',{key:'clock.state.v1'}));return state;}finally{busy=false;}},
    async save(next){if(!state || busy) throw Error('请先载入数据并等待保存完成');const checked=parseState(next);busy=true;try{await call('storage.set',{key:'clock.state.v1',value:checked});state=checked;}finally{busy=false;}}
  };
}
