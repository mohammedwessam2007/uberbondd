// No npm dependency. Only parse the target files, never import them.
const fs = require('node:fs')
const {parse} = require('internal/deps/acorn/acorn/dist/acorn')
const mode = process.argv[2]
function inspect(path) {
  const src = fs.readFileSync(path, 'utf8')
  const tree = parse(src,{ecmaVersion:'latest',sourceType:'module',locations:true,allowHashBang:true})
  const rows = {}, issues = [], mutations = []
  const row = (args=[]) => ({args, edges:[],state:{},laws:[]})
  const name = n => n?.name || n?.property?.name || n?.id?.name || n?.type
  function signature(n) {
    if (n.type==='AssignmentPattern') return signature(n.left)+'?'
    if (n.type==='RestElement') return '...'+signature(n.argument)
    if (n.type==='ObjectPattern') return '{'+n.properties.map(p=>p.key?.name||signature(p)).join(',')+'}'
    if (n.type==='ArrayPattern') return '['+n.elements.map(x=>x?signature(x):'').join(',')+']'
    return name(n)
  }
  function walk(n,r,parent) {
    if (!n?.type) return
    const line = n.loc.start.line
    if (/Function/.test(n.type)) {
      const id = n.id?.name || parent?.key?.name || parent?.id?.name || 'anonymous'
      r = rows[id+'@'+line] = row(n.params.map(signature))
    }
    if(n.type==='ImportDeclaration') r.edges.push(n.source.value)
    if(n.type==='CallExpression') {
      const callee=name(n.callee)
      r.edges.push(callee)
      if(n.callee.object?.name==='assert'||callee==='assert') r.laws.push(callee+'('+n.arguments.map(name).join(',')+')')
    }
    if(n.type==='AssignmentExpression'||n.type==='VariableDeclarator'){
      const rhs = n.right || n.init
      r.state[name(n.left||n.id)] = [name(rhs),name(rhs?.callee)].filter(Boolean)
    }
    if(n.type==='CatchClause' && n.body.body.every(x=>x.type==='EmptyStatement'||x.type==='ContinueStatement'||(x.type==='ReturnStatement'&&!x.argument)))
      issues.push([line,n.loc.end.line,'empty handler'])
    if(/Function/.test(n.type)&&n.body.body?.length===0) issues.push([line,n.loc.end.line,'empty function'])
    if(n.type==='BinaryExpression' && ['<','<=','==','!=','===','!=='].includes(n.operator)){
      const at = src.indexOf(n.operator,n.left.end)
      mutations.push([line,at,at+n.operator.length,({'<':'<=','<=':'<','==':'!=','!=':'==','===':'!==','!==':'==='})[n.operator]])
    }
    if(n.type==='AwaitExpression') mutations.push([line,n.start,n.start+5,''])
    if(n.type==='IfStatement'&&n.test.type==='Literal') issues.push([line,line,'constant branch'])
    for(const child of Object.values(n)) {
      if(Array.isArray(child)) child.forEach(x=>walk(x,r,n))
      else if(child?.type) walk(child,r,n)
    }
  }
  walk(tree,rows.module=row())
  for(const r of Object.values(rows)) r.edges=[...new Set(r.edges)]
  if(mode==='shadow') return rows
  return {issues,mutations:mutations.map(([l,a,b,v])=>[l,...[a,b].map(i=>Buffer.byteLength(src.slice(0,i))),v])}
}
for(const path of JSON.parse(fs.readFileSync(0,'utf8'))) {
  try {console.log(JSON.stringify([path,inspect(path)]))}
  catch(err) {console.log(JSON.stringify([path,{error:err.message}]))}
}
