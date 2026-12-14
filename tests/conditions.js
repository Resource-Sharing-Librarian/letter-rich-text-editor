const assert=require('node:assert/strict');
const {loadGenerator}=require('./behavior.js');
const editor=loadGenerator().window.EmailEditor.create({letterId:'condition-unit',metadataTokens:{
 title:{label:'Title',paths:['notification_data/title']},
 number:{label:'Number',paths:['notification_data/number']},
 flag:{label:'Flag',paths:['$flag']},
 items:{label:'Items',paths:['notification_data/items/item']}
}});
const field=(operator,value='',key='title')=>({field:key,operator,value});
const cases=[];
const add=(name,condition,xml,expected,variables='')=>cases.push({name,code:editor.renderEmailBody(JSON.stringify([{condition,children:[{text:'matched'}]}]),{}),xml,expected:expected?'matched':'',variables});
const xml='<notification_data><title>Test Library.pdf</title><number>10</number><items><item>A</item><item>B</item></items></notification_data>';
add('contains',field('contains','Library'),xml,true);
add('does not contain',field('notContains','Other'),xml,true);
add('starts with',field('startsWith','Test'),xml,true);
add('does not start with',field('notStartsWith','Test'),xml,false);
add('ends with',field('endsWith','.pdf'),xml,true);
add('does not end with',field('notEndsWith','.txt'),xml,true);
add('greater or equal boundary',field('greaterOrEqual','10','number'),xml,true);
add('less or equal boundary',field('lessOrEqual','10','number'),xml,true);
add('greater or equal mismatch',field('greaterOrEqual','11','number'),xml,false);
add('less or equal mismatch',field('lessOrEqual','9','number'),xml,false);
add('membership',field('oneOf','Other | Test Library.pdf'),xml,true);
add('nonmembership',field('notOneOf','Other | Test Library.pdf'),xml,false);
add('exact empty field',field('equalsExactly',''),'<notification_data><title/></notification_data>',true);
add('exact missing field',field('equalsExactly',''),'<notification_data/>',false);
add('NOT empty missing preserves XPath semantics',{not:field('equalsExactly','')},'<notification_data/>',true);
add('NOT empty present empty',{not:field('equalsExactly','')},'<notification_data><title/></notification_data>',false);
add('normalized empty missing',field('empty'),'<notification_data/>',true);
add('exact whitespace',field('equalsExactly','  '),'<notification_data><title>  </title></notification_data>',true);
add('boolean variable false',field('booleanTrue','','flag'),xml,false,'<xsl:variable name="flag" select="false()"/>');
add('boolean variable NOT false',field('booleanFalse','','flag'),xml,true,'<xsl:variable name="flag" select="false()"/>');
add('AND group',{join:'and',children:[field('startsWith','Test'),field('greaterOrEqual','10','number')]},xml,true);
add('nested OR and NOT',{not:{join:'or',children:[field('contains','Other'),field('less','5','number')]}},xml,true);
add('custom XPath',{expression:"contains(notification_data/title, 'Library') and number(notification_data/number) = 10"},xml,true);
add('quoted and angle-bracket value',field('equalsExactly',`He said "it's <fine>"`),'<notification_data><title>He said "it\'s &lt;fine&gt;"</title></notification_data>',true);
cases.push({name:'Repeat / For Each',code:editor.renderEmailBody(JSON.stringify([{repeat:'items',children:[{text:'matched'}]}]),{}),xml,expected:'matchedmatched',variables:''});
cases.push({name:'Custom collection repeat',code:editor.renderEmailBody(JSON.stringify([{repeatExpression:'notification_data/items/item',children:[{text:'matched'}]}]),{}),xml,expected:'matchedmatched',variables:''});
cases.push({name:'Nested relative repeat',code:editor.renderEmailBody(JSON.stringify([{repeatExpression:'notification_data/items',children:[{repeatExpression:'item',children:[{text:'matched'}]}]}]),{}),xml,expected:'matchedmatched',variables:''});
function run(){
 assert.equal(cases.length,27);
 assert(cases.every(item=>!item.code.includes('xmlns:xsl=')),'Condition compilation does not add redundant namespaces');
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{condition:{expression:''},children:[{text:'test'}]}]),{}),/XPath condition/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{repeat:'',children:[{text:'test'}]}]),{}),/variable to repeat/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{repeatExpression:'',children:[{text:'test'}]}]),{}),/XPath collection/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{condition:field('greaterOrEqual','not a number','number'),children:[]}]),{}),/number/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{helper:{name:'bad:name',mode:'value',value:{text:'value'}}}]),{}),/helper name/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{helper:{name:'same',mode:'value',value:{text:'first'}}},{helper:{name:'same',mode:'value',value:{text:'second'}}}]),{}),/different name/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{helper:{name:'missing',mode:'value',value:{field:''}}}]),{}),/Choose a variable/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{repeat:'title',repeatBase:'items',children:[]}]),{}),/field inside/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{block:{name:'bad:name',parameters:[]},children:[]}]),{}),/valid block name/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{block:{name:'valid',parameters:[{name:'x'},{name:'x'}]},children:[]}]),{}),/different name/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{computed:{value:{field:''}}}]),{}),/Choose a variable/);
 assert.throws(()=>editor.renderEmailBody(JSON.stringify([{computed:{value:{call:'substring',args:[{text:'abc'},{number:1},{number:2},{number:3}]}}}]),{}),/Complete the value/);
 assert(cases.find(item=>item.name==='quoted and angle-bracket value').code.includes('&lt;fine&gt;'),'Comparison text is escaped for XML');
 console.log('Condition checks passed (27 rule/repeat cases, draft validation, numeric validation, and XML escaping).');
}
if(require.main===module)run();
module.exports={cases};
