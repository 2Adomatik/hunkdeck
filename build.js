'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = file=>fs.readFileSync(path.join(__dirname,'src',file),'utf8').replace(/\r\n/g,'\n').trim();
function build(data=null) {
  const sources={'css':read('style.css'),code:['core.js','app.js'].map(read).join('\n\n'),
    data: JSON.stringify(data).replace(/</g,'\\u003c')};
  return read('view.html').replace(/@@(css|code|data)@@/g,(_,name)=>sources[name])+'\n';
}
if (require.main===module) fs.writeFileSync(path.join(__dirname,'hunkdeck.html'),build());
module.exports=build;
