// Upgrade existing installations without replacing the web identity or volumes.
import {randomBytes} from "node:crypto"
import {existsSync,writeFileSync} from "node:fs"
for(const role of ["backup","restore"]){
 const path=".secrets/media-"+role
 if(!existsSync(path))writeFileSync(path,randomBytes(10).toString("hex")+":"+randomBytes(24).toString("hex")+"\n",{flag:"wx",mode:0o444})
}
