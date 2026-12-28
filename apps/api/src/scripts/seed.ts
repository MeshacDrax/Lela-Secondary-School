import { demoUsers, moduleData, schoolProfile } from "../data/demoData";

console.log("Demo seed preview");
console.log(`School: ${schoolProfile.name}`);
console.log(`Users: ${demoUsers.length}`);
console.log(`Modules: ${Object.keys(moduleData).length}`);
console.log("Set SEED_DEMO=true on first development startup to initialize a fresh PostgreSQL database.");
