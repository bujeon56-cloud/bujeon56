const root='projects/bujeon56-356f9/databases/(default)/documents';
const base='https://firestore.googleapis.com/v1/'+root;
export async function sender(env) {
  const response=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+env.FIREBASE_WEB_API_KEY,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:env.REMINDER_EMAIL,password:env.REMINDER_PASSWORD,returnSecureToken:true})
  });
  if(!response.ok) throw Error('sender login');
  return database((await response.json()).idToken);
}
function fields(map) {
  return Object.fromEntries(Object.entries(map||{}).map(([k,v])=>[k,
    v.mapValue ? fields(v.mapValue.fields) : v.arrayValue ? (v.arrayValue.values||[]).map(x=>fields(x.mapValue?.fields)) :
    v.stringValue ?? v.timestampValue ?? v.booleanValue ?? v.integerValue]));
}
function row(d) {
  return {...fields(d.fields),id:d.name.split('/').pop(),namePath:d.name,version:d.updateTime};
}
export function database(token) {
  async function request(path,data) {
    const res=await fetch(base+path,{
      method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:data?JSON.stringify(data):undefined
    });
    if(!res.ok) throw Object.assign(Error('database request'),{status:res.status});
    return res.json();
  }
  const commit=writes=>request(':commit',{writes});
  return {
    async job(id){return row(await request('/manualPushJobs/'+id));},
    async list(collectionId,key,value) {
      const structuredQuery={from:[{collectionId}]};
      if(key) structuredQuery.where={fieldFilter:{field:{fieldPath:key},op:'EQUAL',
        value:typeof value==='boolean'?{booleanValue:value}:{stringValue:value}}};
      return (await request(':runQuery',{structuredQuery})).filter(r=>r.document).map(r=>row(r.document));
    },
    async update(job,changes) {
      const values=Object.fromEntries(Object.entries(changes).map(([k,v])=>[k,
        typeof v==='number'?{integerValue:String(v)}:{stringValue:v}]));
      const result=await commit([{update:{name:job.namePath,fields:values},updateMask:{fieldPaths:Object.keys(values)},
        currentDocument:{updateTime:job.version}}]);
      return {...job,...changes,version:result.writeResults[0].updateTime};
    },
    async claim(data) {
      const name=root+'/reminderClaims/'+[data.year,data.date,data.groupId].join('_');
      const values=Object.fromEntries(Object.entries(data).map(([k,stringValue])=>[k,{stringValue}]));
      try {
        await commit([{update:{name,fields:values},currentDocument:{exists:false}}]);
        return true;
      } catch(error) {
        if([403,409,412].includes(error.status)) return false;
        throw error;
      }
    },
    expired(device){
      return commit([{delete:device.namePath,currentDocument:{updateTime:device.version}},
        {delete:root+'/pushRegistrationStatus/'+device.id}]);
    }
  };
}
