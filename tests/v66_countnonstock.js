/* Products marked not stock-tracked stay out of the stock count. The first pass over the
   catalogue skipped them, but a second pass — meant for products moved but never catalogued —
   brought back any that had ledger movements. */
const {chromium}=require("playwright");
const APP="file://"+require("path").join(__dirname,"..","index.html");
const A=[];const chk=(c,n)=>A.push((c?"ok   ":"FAIL ")+n);
(async()=>{
  const b=await chromium.launch({args:["--no-sandbox"]});
  const p=await b.newPage({viewport:{width:1600,height:1000}});
  const errs=[];p.on("pageerror",e=>errs.push(e.message));
  await p.goto(APP,{waitUntil:"domcontentloaded"});await p.waitForTimeout(500);

  await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem("rosamystica:v1"));
    s.channels=[{id:"c1",name:"Purchase",dir:"in",mode:null,kind:null},
                {id:"c2",name:"Shop",dir:"out",mode:null,kind:"sale"}];
    const P=(c,n,stocked)=>({code:c,name:n,type:"goods",supplier:"MRP",supplierRef:"",cost:1,price:5,
      sellable:true,stocked:stocked});
    s.catalogue=[
      P("STK-1","Stocked rosary",true),
      P("NST-IN","Component bought in, not tracked",false),   /* has an in-movement: on hand 10 */
      P("NST-OUT","Till button, sold",false),                 /* has only an out-movement */
      P("NST-NONE","Gift card, never moved",false)];
    const mv=(id,code,dir,qty,ch)=>({id,date:"2026-08-01",channel:ch,dir,batchRef:dir==="in"?"B-1":"",
      code,qty,unitPrice:1,vatRate:0,provider:"MRP",providerRef:"",createdAt:"x"});
    s.ledger=[mv("m1","STK-1","in",4,"Purchase"),mv("m2","NST-IN","in",10,"Purchase"),
              mv("m3","NST-OUT","out",2,"Shop"),mv("m4","UNCAT-1","in",3,"Purchase")];
    s.staging=[];s.count={lines:{}};localStorage.setItem("rosamystica:v1",JSON.stringify(s));});
  await p.reload({waitUntil:"domcontentloaded"});await p.waitForTimeout(700);

  await p.getByRole("button",{name:/^Inventory/}).first().click();await p.waitForTimeout(300);
  await p.getByRole("button",{name:/^Count/}).first().click();await p.waitForTimeout(500);
  const shown=async()=>p.evaluate(()=>[...document.querySelectorAll("tbody tr")].map(t=>(t.querySelector("td")||{}).textContent||"").map(x=>x.trim()).filter(Boolean));

  let c=await shown();
  chk(c.indexOf("STK-1")>=0,"a stocked product is in the count ("+c.join(", ")+")");
  chk(c.indexOf("NST-IN")<0,"a not-tracked product with stock on hand stays out");
  chk(c.indexOf("UNCAT-1")>=0,"a product moved but never catalogued is still listed");

  await p.locator("select").filter({hasText:/Every product/}).first().selectOption("");await p.waitForTimeout(400);
  c=await shown();
  chk(c.indexOf("NST-IN")<0&&c.indexOf("NST-OUT")<0&&c.indexOf("NST-NONE")<0,
      "under 'Every product' no not-tracked product appears ("+c.join(", ")+")");
  chk(c.length===2,"only the stocked and the uncatalogued product are listed");

  /* the downloadable sheet is built from the same rows */
  const basisCodes=await p.evaluate(()=>countBasis(JSON.parse(localStorage.getItem("rosamystica:v1"))).map(r=>r.code));
  chk(basisCodes.indexOf("NST-IN")<0&&basisCodes.indexOf("NST-OUT")<0,"the count basis (and so the sheet) leaves them out too");

  /* a filled sheet naming a not-tracked product says so, and writes nothing for it */
  const fs=require("fs"),os=require("os"),path=require("path");
  const f=path.join(os.tmpdir(),"rm_count_nst.csv");
  fs.writeFileSync(f,"Product code,Counted\nSTK-1,4\nNST-IN,7\nNOPE-9,1\n");
  await p.locator('input[type=file][accept=".csv,.xlsx"]').setInputFiles(f);await p.waitForTimeout(600);
  const err=await p.evaluate(()=>(document.querySelector(".err")||{}).textContent||"");
  chk(/1 row was skipped — not stock-tracked/.test(err),"the skipped not-tracked row is named as such ("+err.trim()+")");
  chk(/1 row was skipped — not in the catalogue or the ledger/.test(err),"and an unknown code keeps its own message");
  const lines=await p.evaluate(()=>Object.keys((JSON.parse(localStorage.getItem("rosamystica:v1")).count||{}).lines||{}));
  chk(lines.length===1&&/STK1/.test(lines[0]),"only the stocked line was taken into the count ("+lines.join(",")+")");

  chk(errs.length===0,"no page errors"+(errs.length?": "+errs[0]:""));
  console.log(A.join("\n"));
  console.log("\n"+A.filter(x=>x.startsWith("ok")).length+"/"+A.length+" passed");
  await b.close();process.exit(A.some(x=>x.startsWith("FAIL"))?1:0);
})();
