const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function check(browser, width, base) {
    const page = await browser.newPage({viewport:{width,height:950}});
    try {
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            // Do not run third-party analytics or transmit anything from fixtures.
            return url.origin === new URL(base).origin || url.hostname === 'cdn.tailwindcss.com'
                ? route.continue() : route.abort();
        });
        await page.goto(base,{waitUntil:'domcontentloaded',timeout:15000});
        await page.getByRole('heading',{name:'Dynamic-EASIX DRI Risk Prediction Model'}).waitFor({timeout:5000});
        await page.getByRole('button',{name:'Load Example'}).click();
        await page.locator('#dri').selectOption('Low-Intermediate');
        const platelets = page.getByLabel('Platelets (×10⁹/L)',{exact:true});
        await platelets.nth(0).waitFor({timeout:5000});
        const compute = page.getByRole('button',{name:'Compute',exact:true});
        const withheld = page.getByText('Estimate withheld.',{exact:false});
        const shown = page.getByText('2-Year Mortality Rate',{exact:true});
        await compute.click();
        await shown.waitFor();
        const initial = await shown.locator('..').innerText();
        const previous = await platelets.nth(1).inputValue();
        await platelets.nth(1).fill('0');
        assert.equal(await platelets.nth(1).getAttribute('aria-invalid'),'true');
        await withheld.waitFor();
        assert.equal(await shown.count(),0,'No stale estimate on edit');
        await compute.click();
        await withheld.waitFor();
        assert.equal(await shown.count(),0);
        await platelets.nth(1).fill(previous);
        assert.equal(await withheld.count(),0);
        assert.equal(await shown.count(),0,'Correction requires re-compute');
        await compute.click();
        assert.equal(await shown.locator('..').innerText(),initial);
        await page.locator('#transplantDate').fill('2025-01-01');
        const file = page.locator('input[type=file]');
        await file.setInputFiles({
            name:'synthetic.csv',mimeType:'text/csv',
            buffer:Buffer.from('Date,LDH,Creatinine,Platelets\n2025-01-31,300,1,150\n2025-03-02,300,1,0\n2025-03-22,300,1,150'),
        });
        await page.getByText('1 imported entry has an invalid platelet count',{exact:false}).waitFor();
        assert.equal(await platelets.nth(1).inputValue(),'0');
        await compute.click();
        await withheld.waitFor();
        assert.equal(await shown.count(),0);
        await platelets.nth(1).fill('150');
        await compute.click();
        await shown.waitFor();
        assert.equal(await platelets.nth(1).getAttribute('aria-invalid'),'false');
        console.log(`Verified ${base} at ${width}px: valid, edited zero, CSV zero, correction`);
    } finally { await page.close(); }
}
(async () => {
    const browser=await chromium.launch();
    try {
        const url=process.env.EASIX_URL || 'http://127.0.0.1:4173/';
        for(const width of [390,1280]) await check(browser,width,url);
    } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
