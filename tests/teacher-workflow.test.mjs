import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync('static/app.js','utf8');
function context(){const c=vm.createContext({pending:[],drafts:{},state:{lessons:[]},student:()=>({teacher_id:'t'}),window:{VehicleCalendar:{conflicts:()=>[]}}});for(const name of ['delivery','slotAvailable'])vm.runInContext(source.split('\n').find(l=>l.startsWith('function '+name+'(')),c);return c}
test('lesson delivery keeps drafts, queued changes and conflicts distinct',()=>{const c=context(),l={id:'a'};assert.equal(c.delivery(l),'Recibido por oficina');c.drafts.a={};assert.equal(c.delivery(l),'Guardado en este dispositivo');c.pending.push({data:{lesson_id:'a'},error:'Conflict'});assert.equal(c.delivery(l),'Necesita revisión')});
test('slots include resource overlaps, pending bookings and maintenance',()=>{const c=context(),d={student_id:'s',vehicle_id:'v',start:'2026-11-26T09:00:00Z',end:'2026-11-26T10:00:00Z'};assert.equal(c.slotAvailable(d),true);c.state.lessons.push({...d,id:'a',teacher_id:'other',status:'planned'});assert.equal(c.slotAvailable(d),false);c.state.lessons[0].end=d.start;assert.equal(c.slotAvailable(d),true);c.pending.push({data:{...d,action:'book'}});assert.equal(c.slotAvailable(d),false);c.pending=[];c.window.VehicleCalendar.conflicts=()=>[{}];assert.equal(c.slotAvailable(d),false)});
