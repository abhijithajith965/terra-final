// Demo data used ONLY when no backend is configured (VITE_API_URL undefined).
export const METRICS={
  moisture:{label:'Soil Moisture',unit:'%',domain:[0,70]},
  temperature:{label:'Temperature',unit:'°C',domain:[20,36]},
  humidity:{label:'Humidity',unit:'%',domain:[40,90]}};
const N={'6H':[24,15],'24H':[24,60],'7D':[28,360],'30D':[30,1440]};
const cur={moisture:42,temperature:28.4,humidity:71};
export function series(metric,range,now=cur){
  const [n,step]=N[range],end=new Date(),w=range==='6H'?.5:1.2;
  const raw=Array.from({length:n},(_,i)=>{const x=i/n,z=Math.sin(i*12.99)*.6;
    return {moisture:43-(i%9)*2.2+z*2,temperature:27.5+2.2*Math.sin(x*6.28*w)+z*.3,humidity:71-8*Math.sin(x*6.28*w+1)+z}[metric]});
  const off=now[metric]-raw[n-1];
  return raw.map((v,i)=>({ts:new Date(end-(n-1-i)*step*6e4).toISOString(),v:+(v+off*i/(n-1)).toFixed(1)}));
}
export const prediction={id:1,plant:'Tomato',condition:'Early Blight',healthy:false,confidence:91.7,low_confidence:false,
  top:[{label:'Early Blight',conf:91.7},{label:'Septoria Leaf Spot',conf:5.1},{label:'Healthy',conf:1.9}],
  means:'The image shows patterns that resemble early blight, a fungal leaf disease often seen as dark spots with concentric rings.',
  treatment:['Remove and destroy the affected lower leaves.','Apply a recommended fungicide as advised by your local Krishi Bhavan.','Avoid overhead watering; water at the base in the morning.'],
  prevention:['Rotate crops each season.','Mulch the soil and keep leaves dry.','Space plants for good airflow.']};
export const healthy={...prediction,id:2,condition:'Healthy',healthy:true,confidence:96.2,top:[{label:'Healthy',conf:96.2}],
  means:'No visible signs of disease were found on this leaf.',treatment:[],prevention:['Keep monitoring weekly.','Maintain even watering.']};
export const chat={en:'Tomato plants usually need watering when the top 2–3 cm of soil is dry. Your soil moisture reading helps: below about 30% is dry. Water at the base, in the morning. (Demo reply — connect the backend for real answers.)',
  ml:'തക്കാളിക്ക് മണ്ണിന്റെ മുകൾഭാഗം 2–3 സെ.മീ ഉണങ്ങിയാൽ വെള്ളം നൽകണം. മണ്ണിലെ ഈർപ്പം ഏകദേശം 30%-ൽ താഴെയായാൽ മണ്ണ് ഉണങ്ങിയതാണ്. രാവിലെ ചുവട്ടിൽ വെള്ളം ഒഴിക്കുക. (ഡെമോ മറുപടി — യഥാർത്ഥ ഉത്തരങ്ങൾക്ക് ബാക്കെൻഡ് ബന്ധിപ്പിക്കുക.)'};
