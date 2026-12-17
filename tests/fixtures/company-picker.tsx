// Isolated picker UI fixture: the proposal is captured locally; persistence is tested against Firebase emulators.
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ProcedureCompanyPicker} from '../../src/procedures/ProcedureCompanyPicker';
import type {ProcedureCompany} from '../../shared/procedures';
import '../../src/styles/styles.css';
import '../../src/styles/editor-studio.css';
function PickerFixture() {
  const companies: ProcedureCompany[] = [{key:'existing',name:'Existing Labs',years:[2026]}];
  const [value,setValue]=useState('');
  const [proposal,setProposal]=useState('');
  return <main style={{padding:24,maxWidth:600}}>{proposal
    ? <p>Proposed company: {proposal}</p>
    : <ProcedureCompanyPicker companies={companies} value={value} onChange={setValue} loading={false} disabled={false} invalid={false} onPropose={setProposal}/>}</main>;
}
createRoot(document.getElementById('root')!).render(<PickerFixture/>);
