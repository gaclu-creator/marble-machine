const MARBLE_CONFIG = {
  minBet: 5, maxBet: 50, betSteps: [5, 10, 20, 50],
  startBalance: 100, adReward: 50, slotCount: 10,
  multipliers: [
    { value: 2, litSlots: 5 }, { value: 4, litSlots: 3 },
    { value: 6, litSlots: 2 }, { value: 8, litSlots: 1 },
    { value: 10, litSlots: 1 }
  ]
};
if (typeof module !== 'undefined') module.exports = MARBLE_CONFIG;
