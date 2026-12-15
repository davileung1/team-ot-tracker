const fs = require('fs');

async function fetchAllIssues(repo, token) {
  let page = 1;
  let allIssues = [];

  while (true) {
    const url = `https://api.github.com/repos/${repo}/issues?labels=ot-record&state=open&per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json'
      }
    });

    if (!res.ok) {
      throw new Error(`GitHub API request failed with status ${res.status}: ${await res.text()}`);
    }

    const issues = await res.json();
    if (!Array.isArray(issues) || issues.length === 0) break;

    allIssues = allIssues.concat(issues);
    page++;
  }

  return allIssues;
}

function getBiMonthlyPeriod(dateStr) {
  const [yearStr, monthStr] = dateStr.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  // Group into 2-month cycles: Jan-Feb, Mar-Apr, May-Jun, Jul-Aug, Sep-Oct, Nov-Dec
  const startMonth = month % 2 === 1 ? month : month - 1;
  const endMonth = startMonth + 1;

  return `${year}-${String(startMonth).padStart(2, '0')} to ${String(endMonth).padStart(2, '0')}`;
}

function formatHktTimestamp(dateObj = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(dateObj);
}

async function run() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;

  if (!token || !repo) {
    throw new Error('Missing GITHUB_TOKEN or GITHUB_REPOSITORY environment variables.');
  }

  const issues = await fetchAllIssues(repo, token);
  const summary = {};

  for (const issue of issues) {
    // Skip pull requests if returned by the issues endpoint
    if (issue.pull_request) continue;

    const match = issue.body && issue.body.match(/```json\s*([\s\S]*?)\s*```/);
    if (!match) continue;

    let record;
    try {
      record = JSON.parse(match[1]);
    } catch (err) {
      console.warn(`Skipping issue #${issue.number}: invalid JSON payload.`);
      continue;
    }

    const effectiveStartDate = record.startDate || record.date;
    const mins = Number(record.minutes);
    const name = (record.name || '').trim();

    if (!effectiveStartDate || !name || Number.isNaN(mins) || mins <= 0) {
      console.warn(`Skipping issue #${issue.number}: missing or invalid fields.`);
      continue;
    }

    const period = getBiMonthlyPeriod(effectiveStartDate);

    if (!summary[period]) summary[period] = {};
    if (!summary[period][name]) summary[period][name] = 0;

    summary[period][name] += mins;
  }

  const hkTimestamp = formatHktTimestamp(new Date());

  let report = `# Bi-Monthly OT & CL Summary (HKT)\n\n`;
  report += `*Last updated: ${hkTimestamp} HKT*\n\n`;
  report += `> **Rules:** 4 hours (240 mins) = **0.5 days CL**; 8 hours (480 mins) = **1.0 day CL**. Remaining minutes below 4 hours are treated as **Early Leave**.\n\n`;

  const periods = Object.keys(summary).sort().reverse();

  if (periods.length === 0) {
    report += `No open \`ot-record\` issues found.\n`;
  } else {
    for (const period of periods) {
      report += `## Period: ${period}\n\n`;
      report += `| Team Member | Total OT | CL Earned (4h = 0.5d) | Early Leave Balance |\n`;
      report += `| :--- | :--- | :--- | :--- |\n`;

      const users = Object.keys(summary[period]).sort();
      for (const name of users) {
        const totalMins = summary[period][name];
        const totalHours = (totalMins / 60).toFixed(2);

        // 4 hours = 240 minutes = 0.5 days CL
        const halfDayBlocks = Math.floor(totalMins / 240);
        const clDays = halfDayBlocks * 0.5;

        // Remainder (< 240 mins) -> Early Leave
        const leftoverMins = totalMins % 240;
        const elHours = Math.floor(leftoverMins / 60);
        const elMins = leftoverMins % 60;

        report += `| ${name} | ${totalHours} hrs (${totalMins}m) | **${clDays} days** | ${elHours}h ${elMins}m |\n`;
      }

      report += `\n`;
    }
  }

  fs.writeFileSync('OT_REPORT.md', report, 'utf8');
  console.log(`HKT Report generated successfully at ${hkTimestamp} HKT.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
