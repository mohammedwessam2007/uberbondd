const {parse} = require('internal/deps/acorn/acorn/dist/acorn')
const {createHash} = require('node:crypto')
const {readFileSync} = require('node:fs')
const {source, rules, pair} = JSON.parse(readFileSync(0,'utf8'))
const options = {ecmaVersion:'latest',sourceType:'module',allowHashBang:true}
const normalize = (key,value) => ['start','end','raw'].includes(key) ? undefined : typeof value === 'bigint' ? value.toString() : value
const hash = n => createHash('sha256').update(JSON.stringify(n,normalize)).digest('hex')
function expression(text) {
  const program=parse('('+text+'\n)',options)
  if(program.body.length!==1 || !program.body[0].expression) throw Error('expected an expression')
  return program.body[0].expression
}
if (pair) {
  const n = expression(pair[0])
  if (!/^(Binary|Logical|Conditional|Unary)Expression$/.test(n.type)) throw Error('unsupported rewrite target')
  expression(pair[1])
  console.log(JSON.stringify({key:hash(n),after:pair[1],language:'js'}))
} else {
  const edits=[]
  function visit(n) {
    if(!n?.type) return
    if (/^(Binary|Logical|Conditional|Unary)Expression$/.test(n.type)) {
      const rule=rules[hash(n)]
      if(rule) {
        expression(rule.after)
        edits.push([n.start,n.end,rule.after])
        return
      }
    }
    for(const child of Object.values(n)) {
      if(Array.isArray(child)) child.forEach(visit)
      else if(child?.type) visit(child)
    }
  }
  visit(parse(source,options))
  let output=source
  for(const [start,end,value] of edits.sort((a,b)=>b[0]-a[0])) output=output.slice(0,start)+'('+value+')'+output.slice(end)
  parse(output,options)
  console.log(JSON.stringify(output))
}
