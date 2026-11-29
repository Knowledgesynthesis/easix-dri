import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { calculateEasix } from '../hooks/useEasixCalculation';
import { DRI, type LabRow } from '../types';
import { parseFile } from '../utils/fileParser';

const row = (day: string, platelets: string, id = day): LabRow => (
    { id, day, ldh: '300', creatinine: '1', platelets }
);
const dri = DRI.LowIntermediate;
const baseline = [row('30', '150'), row('60', '150')];
const expected = 16.065043073424224;

test('valid inputs retain the pre-fix result and effects', () => {
    const result = calculateEasix(baseline, dri);
    assert.equal(result.eventRate2yr, expected);
    assert.equal(result.slope, 0);
    assert.deepEqual(result.points.map(point => point.log2Easix), [1, 1]);
    assert.deepEqual(result.invalidPlateletRowIds, []);
    assert.equal(calculateEasix([row('30', '150'), row('60', '+1.50e2')], dri).eventRate2yr, expected);
});
for (const bad of ['0', '-0', '0.0', '0e4', '-1', 'Infinity', '1e999', '150 mg', '>10', 'NaN']) {
    test(`holds even when other rows are valid: ${bad}`, () => {
        const result = calculateEasix([...baseline, row('80', bad)], dri);
        assert.equal(result.eventRate2yr, null);
        assert.equal(result.slopeAtLandmark, null);
        assert.equal(result.log2easixAtLandmark, null);
        assert.deepEqual(result.invalidPlateletRowIds, ['80']);
        assert.equal(result.points.length, 2);
    });
}
test('zero blocks the original two-row repro, and correction restores the same result', () => {
    assert.equal(calculateEasix([baseline[0], row('60', '0')], dri).eventRate2yr, null);
    assert.equal(calculateEasix(baseline, dri).eventRate2yr, expected);
});
test('missing stays missing; explicit invalids at window edges or unknown day block', () => {
    assert.equal(calculateEasix([...baseline, row('80', ' ')], dri).eventRate2yr, expected);
    for (const day of ['20', '120', '']) assert.equal(calculateEasix([...baseline, row(day, '0')], dri).eventRate2yr, null);
    for (const day of ['19', '121']) assert.equal(calculateEasix([...baseline, row(day, '0')], dri).eventRate2yr, expected);
});

const date = '2025-01-01';
const scenarios = {
    'standard dates': [
        ['Date','LDH','Creatinine','Platelets'],
        ['2025-01-31',300,1,150], ['2025-03-02',300,1,0], ['2025-03-22',300,1,150],
    ],
    'standard days': [
        ['Day','LDH','Creatinine','Platelets'],
        [30,300,1,150], [60,300,1,0], [80,300,1,150],
    ],
    transposed: [
        ['Date','2025-01-31','2025-03-02','2025-03-22'], ['LDH',300,300,300],
        ['Creatinine',1,1,1], ['Platelets',150,0,150],
    ],
    'key-value with a later duplicate': [
        ['Lab','Value','Date'],
        ...['2025-01-31','2025-03-02','2025-03-22'].flatMap((day,i) => [
            ['LDH',300,day], ['Creatinine',1,day], ['Platelets',i===1?0:150,day], ['Platelets',150,day],
        ]),
    ],
    'vertical with inline values': [
        ...['2025-01-31','2025-03-02','2025-03-22'].flatMap((day,i) =>
            [[day],['LDH',300],['Creatinine',1],['Platelets',i===1?0:150]]),
    ],
    'vertical with zero below the label': [
        ...['2025-01-31','2025-03-02','2025-03-22'].flatMap((day,i) =>
            [[day],['LDH',300],['Creatinine',1],['Platelets'],[i===1?0:'150']]),
    ],
    'invalid platelet on an otherwise incomplete day': [
        ['Date','LDH','Creatinine','Platelets'],
        ['2025-01-31',300,1,150], ['2025-03-02','','',0], ['2025-03-22',300,1,150],
    ],
};
async function makeImport(rows: Array<Array<string | number>>, format: 'csv' | 'xlsx') {
    if (format === 'csv') return new File([rows.map(r => r.join(',')).join('\n')], 'synthetic.csv');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Synthetic');
    return new File([XLSX.write(wb,{type:'array',bookType:'xlsx'})], 'synthetic.xlsx');
}
for (const [label, rows] of Object.entries(scenarios)) for (const format of ['csv','xlsx'] as const) {
    test(`${format}: ${label} holds estimate`, async () => {
        const parsed = await parseFile(await makeImport(rows, format),date);
        assert.equal(parsed.error,undefined);
        assert.equal(parsed.invalidPlatelets,1);
        assert.equal(parsed.complete,2);
        assert.equal(parsed.imported.find(r=>r.day==='60')?.platelets,'0');
        assert.equal(calculateEasix(parsed.imported,dri).eventRate2yr,null);
    });
}
for (const format of ['csv','xlsx'] as const) {
    test(`${format}: valid, blank and malformed platelets are distinct`, async () => {
        for (const [input, expectedInvalid] of [['150',0],['',0],['150x',1]] as const) {
            const parsed = await parseFile(await makeImport([
                ['Date','LDH','Creatinine','Platelets'],
                ['2025-01-31',300,1,150], ['2025-03-02',300,1,input],
                ['2025-03-22',300,1,150],
            ],format),date);
            assert.equal(parsed.invalidPlatelets,expectedInvalid);
            assert.equal(parsed.complete,input === '150' ? 3 : 2);
            assert.equal(calculateEasix(parsed.imported,dri).eventRate2yr === null, Boolean(expectedInvalid));
        }
    });
}
