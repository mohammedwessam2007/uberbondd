// Exercise UberBond's local compute ledger. No provider SDK or paid reservations.
import {createComputeBudget, reserveCompute, releaseCompute, commitCompute, computeBudgetSummary} from '../src/ai-compute-budget.mjs'

let seed = 19937
const random = n => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) % n)
const date = '2026-12-18T00:00:00Z'
const count = Number(process.argv[2] || 250000)
if (!Number.isSafeInteger(count) || count < 1) throw RangeError('invalid count')
for (let i=0; i<count; i++) {
  const start = seed
  const totalTokens = random(4097)
  let budget = createComputeBudget({totalTokens,date,budgetNonce:String(i)})
  let free = totalTokens
  const trace = []
  const states = new Map()
  const events = ['reserve','release','commit','reserve','commit','release'].map(op =>
    ({op,tick:random(19),taskId:String(random(3)),amount:random(2049)})).sort((a,b)=>a.tick-b.tick)
  for (const {op,tick,taskId,amount} of events) {
    const old = states.get(taskId)
    const held = typeof old === 'number'
    const args = {budget,date,taskId}
    let result, expected
    if (op === 'reserve') {
      expected = old === undefined && amount <= free
      result = reserveCompute({...args,provider:'local',tokenCeiling:amount})
      if (expected) {
        states.set(taskId,amount)
        free -= amount
      }
    } else if (op === 'release') {
      expected = held
      result = releaseCompute(args)
      if (expected) {
        states.delete(taskId)
        free += old
      }
    } else {
      expected = held && amount <= old
      result = commitCompute({...args,actualTokens:amount})
      if (expected) {
        states.set(taskId,'spent')
        free += old-amount
      }
    }
    trace.push([tick,op,taskId,amount])
    if(result.ok) budget=result.budget
    const actual=computeBudgetSummary(budget)
    if(result.ok!==expected || actual.availableTokens!==free || actual.businessEffectAuthority!=='NONE') {
      console.error(['case='+i+' seed='+start,JSON.stringify(trace),JSON.stringify({expected,free}),JSON.stringify({ok:result.ok,free:actual.availableTokens})].join('\n'))
      process.exit(1)
    }
  }
}
console.log(JSON.stringify({schedules:count,transitions:6*count,seed:19937}))
