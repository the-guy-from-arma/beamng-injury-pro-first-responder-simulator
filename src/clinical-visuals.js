(function (root) {
  'use strict';
  function list(value){return Array.isArray(value)?value:[];}
  var anatomy=[
    {key:'head',label:'Head & face',path:'M116 22C116 6 144 6 144 22L142 39Q130 52 118 39Z'},
    {key:'neck',label:'Neck & spine',path:'M121 45L139 45L142 61L118 61Z'},
    {key:'chest',label:'Chest & lungs',path:'M118 58Q101 60 94 72L100 139Q130 150 160 139L166 72Q159 60 142 58L137 65L123 65Z'},
    {key:'abdomen',label:'Abdomen',path:'M101 142Q130 152 159 142L156 189Q130 199 104 189Z'},
    {key:'pelvis',label:'Pelvis',path:'M104 192Q130 201 156 192L164 227L140 241L130 228L120 241L96 227Z'},
    {key:'arms',label:'Arms & hands',path:'M92 74Q79 78 77 101L66 152L63 191L55 217Q51 228 58 230L65 224L66 237Q73 242 77 233L83 210L86 166L104 107ZM168 74Q181 78 183 101L194 152L197 191L205 217Q209 228 202 230L195 224L194 237Q187 242 183 233L177 210L174 166L156 107Z'},
    {key:'legs',label:'Legs & feet',path:'M98 232L122 245L124 300L120 337L117 394L119 406L114 419L91 419Q83 413 92 405L96 389L93 336L91 300ZM162 232L138 245L136 300L140 337L143 394L141 406L146 419L169 419Q177 413 168 405L164 389L167 336L169 300Z'}
  ];
  function family(f){var r=String(f.region||'').toLowerCase(),t=String(f.title||f.name||'').toLowerCase();
    if(/neck|cervical|spine/.test(r))return 'neck';if(/head|face|brain/.test(r))return 'head';
    if(/chest|thorax|lung|heart|aorta/.test(r))return 'chest';if(/abdomen|bowel|kidney|liver|spleen|stomach|pancreas/.test(r))return 'abdomen';
    if(/pelvis/.test(r))return 'pelvis';if(/arm|forearm|wrist|hand|shoulder/.test(r))return 'arms';if(/femur|thigh|leg|ankle|foot|knee/.test(r))return 'legs';
    if(/head|brain|face/.test(t))return 'head';if(/neck|spine/.test(t))return 'neck';if(/chest|rib|lung/.test(t))return 'chest';if(/pelvi|hip/.test(t))return 'pelvis';if(/arm|wrist|hand/.test(t))return 'arms';if(/thigh|femur|leg|knee|foot|ankle/.test(t))return 'legs';return 'other';
  }
  function body(patient){var findings=patient&&patient.assessed?list(patient.findings):[];return anatomy.map(function(zone){var list=findings.filter(function(f){return family(f)===zone.key;});var severity=list.reduce(function(n,f){return Math.max(n,/critical|severe|fatal/i.test(f.severity||'')?3:/moderate|serious/i.test(f.severity||'')?2:1);},0);return {key:zone.key,label:zone.label,path:zone.path,count:list.length,severity:severity,findings:list};});}
  function plot(readings,key,width,height){var values=list(readings).filter(function(r){return Number.isFinite(r[key]);});if(!values.length)return {points:'',count:0};
    var limits={pulse:200,oxygen:100,respiratory:60,systolic:180,bleed:1000,lost:5000},max=Math.max(limits[key]||1,Math.max.apply(null,values.map(function(r){return r[key];}))),min=0;
    return {points:values.map(function(v,i){return ((values.length===1?0:i/(values.length-1))*width).toFixed(1)+','+(height-(v[key]-min)/(max-min)*height).toFixed(1);}).join(' '),count:values.length,min:min,max:max,first:values[0][key],last:values[values.length-1][key]};
  }
  var kitPaths={fentanyl:'M5 3L21 19M2 6L7 1M7 7L16 16M4 10L10 4M14 20L20 14M18 18L23 23',naloxone:'M8 9H18V23H8ZM10 5H16V9M13 1V5M13 2H22V6',assess:'M12 3V21M3 12H21M7 7L17 17M17 7L7 17',bleeding:'M5 6H19V18H5ZM12 8V16M8 12H16',tourniquet:'M6 5Q2 12 6 19H18Q22 12 18 5ZM8 9H16V15H8ZM12 3V9',breathing:'M4 4V11Q4 19 10 19H14Q20 19 20 11V4M12 2V11M12 7L7 12M12 7L17 12',collar:'M4 7L8 4V10Q12 15 16 10V4L20 7V19H4Z',iv:'M7 4H17V15H7ZM10 1H14M12 15V20Q12 23 18 22M10 8H14M12 6V10',limb:'M7 3L17 21M4 6L14 24M5 9L11 6M8 15L14 12M11 21L17 18',cpr:'M3 12H7L10 4L14 20L17 12H21',recheck:'M18 7A8 8 0 1 0 20 16M18 2V8H24',transport:'M3 7H16V18H3ZM16 11H20L23 15V18H16M7 18V22M19 18V22M7 9V15M4 12H10',monitor:'M2 3H22V18H2ZM6 22H18M12 18V22M4 11H8L10 7L13 14L16 10H20'};
  function vehicle(record,index){var imp=record.impacts||{},events=list(imp.events),selected=events[Math.max(0,Math.min(index||0,events.length-1))]||{};
    var marks=list(imp.zones).filter(function(z){return Number.isFinite(z.cm);}).map(function(z){var k=(z.key||z.label||'').toLowerCase(),x=/left|fl|rl/.test(k)?90:/right|fr|rr/.test(k)?210:150,y=/front|dash|fl|fr/.test(k)?83:/rear|rl|rr/.test(k)?275:/roof/.test(k)?155:190;return {label:z.label,cm:z.cm,x:x,y:y,key:z.key||z.label};});
    return {marks:marks,events:events,selected:selected,bearing:Number.isFinite(selected.bearing)?selected.bearing:null,maxG:Math.max(1,...events.map(function(e){return e.peakG||0;}))};
  }
  function textPages(text,max){var result=[],line='';String(text||'').split(/\s+/).forEach(function(word){while(word.length>max){if(line){result.push(line);line='';}result.push(word.slice(0,max));word=word.slice(max);}if(line.length+word.length+1>max){result.push(line);line='';}line+=(line?' ':'')+word;});if(line)result.push(line);return result.length?result:['No narrative recorded.'];}
  var api={body:body,family:family,plot:plot,kitPaths:kitPaths,vehicle:vehicle,textPages:textPages};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGClinicalVisuals = api;
})(typeof window !== 'undefined' ? window : globalThis);
