import assert from 'node:assert';
const config = {
  minBet: 5, maxBet: 50, slotCount: 12,
  multipliers: [
    { value: 1, litSlots: 5 }, { value: 3, litSlots: 3 },
    { value: 6, litSlots: 2 }, { value: 8, litSlots: 1 },
    { value: 10, litSlots: 1 }
  ]
};
const expected = config.multipliers.map(m => m.value * m.litSlots / config.slotCount);
assert.deepEqual(expected.map(x => x.toFixed(3)), ['0.417','0.750','1.000','0.667','0.833']);
assert.equal(config.minBet, 5);
assert.equal(5 * 10, 50);
console.log('test-core ok', expected.map(x => x.toFixed(3)).join('/'));
