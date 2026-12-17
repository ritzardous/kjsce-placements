import { test } from 'node:test';
import assert from 'node:assert/strict';
import { framatomeIksAliasPairs, planReviewedAliases, reviewedAliasPairs, type CatalogFields } from '../../scripts/reviewed-company-aliases.js';
test('reviewed catalog plan touches exactly ten identities and only alias metadata on legacy documents',()=>{
  const rows=new Map<string,CatalogFields>(reviewedAliasPairs.flatMap(([key,alias])=>[[key,{name:key,years:[2026]}],[alias,{name:alias,years:[2025,2026]}]]));
  const before=JSON.stringify([...rows]),plan=planReviewedAliases(rows);
  assert.equal(plan.length,10);
  for(const [key,alias] of reviewedAliasPairs){assert.deepEqual(plan.find(row=>row.key===key)!.fields.years,[2025,2026]);assert.deepEqual(plan.find(row=>row.key===alias)!.fields,{aliasOf:key});}
  assert.equal(JSON.stringify([...rows]),before);
  rows.get('aptia-india')!.aliasOf='different-company';assert.throws(()=>planReviewedAliases(rows),/conflicting alias/);
});

test('Framatome and IKS repair touches only the four confirmed documents', () => {
  const rows = new Map<string,CatalogFields>([
    ['framatome',{name:'Framatome',years:[2027]}],
    ['framatome-pvt-ltd',{name:'Framatome Pvt. Ltd.',years:[2025]}],
    ['iks-health',{name:'IKS Health',years:[2027]}],
    ['iks',{name:'IKS',years:[2026]}],
    ['aptia',{name:'Aptia',years:[2026]}],
  ]);
  assert.deepEqual(planReviewedAliases(rows,framatomeIksAliasPairs),[
    {key:'framatome',fields:{name:'Framatome',years:[2025,2027],aliasOf:null}},
    {key:'framatome-pvt-ltd',fields:{aliasOf:'framatome'}},
    {key:'iks-health',fields:{name:'IKS Health',years:[2026,2027],aliasOf:null}},
    {key:'iks',fields:{aliasOf:'iks-health'}},
  ]);
});
