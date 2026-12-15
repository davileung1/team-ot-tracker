const fs = require('fs');

async function fetchAllIssues(repo, token) {
  let page = 1;
  let allIssues = [];
  while (true) {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues?labels=ot-record&state=open&per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const issues = await res.json();
    if (!Array.isArray(issues) || issues.length === 0) break;
    allIssues = allIssues.concat(issues);
    page++;
  }
  return allIssues;
}

async function run() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const issues = await fetchAllIssues(repo, token);

  const summary = {};

  for (const issue of issues) {
    const match = issue.body && issue.body.match(/```json\n([\s\S]*?)\n```/);
    if (!match) continue;

    const record = JSON.parse(match[1]);
    const [year, monthStr] = record.date.split('-');
    const month = parseInt(monthStr, 10);
    
    // Group into 2-month cycles: Jan-Feb, Mar-Apr, May-Jun, Jul-Aug, Sep-Oct, Nov-Dec
    const startMonth = month % 2 === 1 ? month : month - 1;
    const endMonth = startMonth + 1;
    const period = `${year}-${String(startMonth).padStart(2, '0')} to ${String(endMonth).padStart(2, '0')}`;

    if (!summary[period]) summary[period] = {};
    if (!summary[period][record.name]) summary[period][record.name] = 0;

    summary[period][record.name] += record.minutes;
  }

  // Format current timestamp in Hong Kong Time (UTC+8)
  const hkTimestamp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date());

  let report = `# Bi-Monthly OT & CL Summary (HKT)\n\n`;
  report += `*Last updated: ${hkTimestamp} HKT*\n\n`;

  for (const [period, users] of Object.entries(summary).sort().reverse()) {
    report += `## Period: ${period}\n`;
    report += `| Team Member | Total OT | CL Earned (4h = 0.5d) | Early Leave Balance |\n`;
    report += `| :--- | :--- | :--- | :--- |\n`;

    for (const [name, totalMins] of Object.entries(users).sort()) {
      const totalHours = (totalMins / 60).toFixed(2);
      
      // 4 hours (240 mins) = 0.5 day CL
      const halfDayBlocks = Math.floor(totalMins / 240);
      const clDays = halfDayBlocks * 0.5;
      
      // Remainder (< 4 hours) -> Early Leave
      const leftoverMins = totalMins % 240;
      const elHours = Math.floor(leftoverMins / 60);
      const elMins = leftoverMins % 60;

      report += `| ${name} | ${totalHours} hrs (${totalMins}m) | **${clDays} days** | ${elHours}h ${elMins}m |\n`;
    }
    report += `\n`;
  }

  fs.writeFileSync('OT_REPORT.md', report);
  console.log("HKT Report generated successfully.");
}

run();
