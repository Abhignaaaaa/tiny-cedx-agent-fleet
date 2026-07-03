"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const db_js_1 = __importDefault(require("./db.js"));
async function main() {
    try {
        await db_js_1.default.init();
        console.log('Database schema initialization completed successfully.');
        process.exit(0);
    }
    catch (err) {
        console.error('Database schema initialization failed:', err);
        process.exit(1);
    }
}
main();
//# sourceMappingURL=init.js.map