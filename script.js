const $=id=>document.getElementById(id);
let library=[],activeSubject="all";
const grid=$("resultsGrid"),query=$("query");
function esc(v){return String(v||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
function tokens(s){return s.toLowerCase().split(/[^a-z0-9+#]+/).filter(x=>x.length>1);}
function renderChips(){
 const box=$("subjectChips");box.innerHTML="";
 [{slug:"all",name:"All subjects"},...library.map(x=>({slug:x.slug,name:x.name}))].forEach(s=>{
  const b=document.createElement("button");b.className="chip"+(activeSubject===s.slug?" active":"");b.textContent=s.name;
  b.onclick=()=>{activeSubject=s.slug;renderChips();runSearch();};box.append(b);
 });
}
function card(t,subject){
 const points=t.points.split(/(?<=[.!?])\s+/).filter(Boolean).map(x=>"<li>"+esc(x)+"</li>").join("");
 return '<article class="card"><div class="card-top"><span class="tag">'+esc(subject)+'</span><span class="level">STUDY NOTE</span></div><h3>'+esc(t.title)+'</h3><p>'+esc(t.summary)+'</p><div class="section-label">KEY POINTS</div><ul>'+points+'</ul><div class="section-label">FLOW DIAGRAM</div><div class="flow">'+esc(t.flow)+'</div><div class="section-label">EXAMPLE</div><div class="example">'+esc(t.example)+'</div><div class="section-label">PROGRAM / COMMAND</div><pre class="code">'+esc(t.code)+'</pre></article>';
}
function runSearch(){
 const q=query.value.trim(),terms=tokens(q);let found=[];
 library.filter(s=>activeSubject==="all"||s.slug===activeSubject).forEach(s=>s.topics.forEach(t=>{
  const hay=(t.title+" "+t.summary+" "+t.points+" "+t.keywords.join(" ")).toLowerCase();let score=0;
  terms.forEach(w=>{if(t.title.toLowerCase().includes(w))score+=5;if(t.keywords.some(k=>k.toLowerCase().includes(w)))score+=4;if(t.summary.toLowerCase().includes(w))score+=2;if(t.points.toLowerCase().includes(w))score+=1;});
  if(!terms.length||score>0)found.push({t,subject:s.name,score});
 }));
 found.sort((a,b)=>b.score-a.score);found=found.slice(0,24);
 $("resultTitle").textContent=q?'Search results for "'+q+'"':(activeSubject==="all"?"Explore subjects":library.find(s=>s.slug===activeSubject)?.name||"Study topics");
 $("resultCount").textContent=found.length+" topics";
 if(!found.length){grid.innerHTML='<div class="empty"><span>⌕</span><b>No matching data found</b><p>Try a subject name or a shorter topic keyword. This library returns stored study data only.</p></div>';return;}
 grid.innerHTML=found.map(x=>card(x.t,x.subject)).join("");
}
async function init(){
 try{
  const r=await fetch("data/subjects/index.json");if(!r.ok)throw Error("Index file unavailable");
  const manifest=await r.json();
  library=await Promise.all(manifest.map(async s=>{const res=await fetch(s.file);if(!res.ok)throw Error("Could not load "+s.name);return res.json();}));
  $("libraryState").textContent="● "+library.length+" subject folders";
  $("dataStatus").textContent=library.reduce((n,s)=>n+s.topics.length,0)+" topics loaded";
  renderChips();runSearch();
 }catch(e){
  $("libraryState").textContent="Library load failed";$("dataStatus").textContent="Check data files";
  grid.innerHTML='<div class="empty"><b>Study data could not be loaded</b><p>'+esc(e.message)+'</p></div>';
 }
}
$("searchForm").addEventListener("submit",e=>{e.preventDefault();runSearch();});
query.addEventListener("input",()=>{if(query.value.trim().length===0)runSearch();});
init();