import { fromSspai, from36kr, fromIthome, normalize } from "./src/index.js";

const names = ["36kr", "ithome", "sspai"];
const res = await Promise.allSettled([from36kr(), fromIthome(), fromSspai()]);
const merged = [];
res.forEach((r, i) => {
  if (r.status === "fulfilled") {
    console.log(`${names[i]}: ${r.value.length} 条`);
    merged.push(...r.value);
  } else {
    console.log(`${names[i]}: 失败 ${r.reason?.message ?? r.reason}`);
  }
});

const rows = normalize(merged);
console.log(`\n归一化后 ${rows.length} 条：`);
for (const r of rows.slice(0, 12)) {
  console.log(`  [${r.category}] ${r.source} | ${r.title.slice(0, 48)}`);
}
