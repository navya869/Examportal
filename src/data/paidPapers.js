const questionBanks = {
  'jee-main-pro': [
    { prompt: 'For x^2 - 2(a + 1)x + a^2 = 0, the roots differ by 6. What is the positive value of a?', options: ['1', '2', '3', '4'], answerIndex: 3, explanation: 'The squared root difference is the discriminant: 4((a + 1)^2 - a^2) = 4(2a + 1). Setting it to 36 gives a = 4.' },
    { prompt: 'A particle has position x(t) = t^3 - 6t^2 + 9t. At what positive time does it have zero acceleration?', options: ['1 s', '2 s', '3 s', '4 s'], answerIndex: 1, explanation: 'Acceleration is xʺ(t) = 6t - 12, which is zero at t = 2 s.' },
    { prompt: 'The tangent to y = x^2 + 1 at x = 1 meets the x-axis at what value of x?', options: ['-1', '0', '1', '2'], answerIndex: 1, explanation: 'At x = 1 the tangent is y = 2x. It crosses the x-axis at x = 0.' },
    { prompt: 'If vectors a and b have magnitudes 3 and 4 and a·b = 6, what is |a × b|?', options: ['6√3', '2√21', '6√2', '√84'], answerIndex: 0, explanation: '|a × b|² = |a|²|b|² - (a·b)² = 144 - 36 = 108.' },
    { prompt: 'A projectile is launched at speed 20 m/s at 30° above horizontal. Take g = 10 m/s². What is its maximum height?', options: ['5 m', '10 m', '15 m', '20 m'], answerIndex: 0, explanation: 'The vertical speed is 10 m/s, so H = u_y²/(2g) = 100/20 = 5 m.' },
    { prompt: 'Two 6 Ω resistors are in parallel, and that combination is in series with 4 Ω. What is the total resistance?', options: ['7 Ω', '8 Ω', '10 Ω', '16 Ω'], answerIndex: 0, explanation: 'The parallel pair has resistance 3 Ω; in series the total is 3 + 4 = 7 Ω.' },
    { prompt: 'A first-order reaction has half-life 20 minutes. What fraction remains after 60 minutes?', options: ['1/3', '1/6', '1/8', '1/9'], answerIndex: 2, explanation: 'Sixty minutes is three half-lives, leaving (1/2)^3 = 1/8.' },
    { prompt: 'For a buffer with equal concentrations of weak acid and conjugate base, what is the pH?', options: ['pKa - 1', 'pKa', '7', '14 - pKa'], answerIndex: 1, explanation: 'The Henderson-Hasselbalch equation gives pH = pKa + log(1) = pKa.' },
    { prompt: 'How many distinct arrangements can be made from the letters of LEVEL?', options: ['20', '30', '60', '120'], answerIndex: 1, explanation: 'There are 5! arrangements, divided by 2! for each repeated letter: 120/4 = 30.' },
    { prompt: 'A fair die is rolled twice. Given that the sum is even, what is the probability that both rolls are even?', options: ['1/4', '1/3', '1/2', '2/3'], answerIndex: 2, explanation: 'There are 18 even-sum outcomes and 9 even-even outcomes, so the probability is 1/2.' },
    { prompt: 'For a 2 kg block on a frictionless surface, a 10 N force acts for 3 s from rest. What is its final kinetic energy?', options: ['75 J', '100 J', '225 J', '300 J'], answerIndex: 2, explanation: 'Acceleration is 5 m/s², so v = 15 m/s and kinetic energy is 1/2 × 2 × 15² = 225 J.' },
    { prompt: 'At constant temperature, a gas volume is reduced from 8 L to 2 L. If the initial pressure is 1.5 atm, what is the final pressure?', options: ['3 atm', '4.5 atm', '6 atm', '12 atm'], answerIndex: 2, explanation: 'Boyle’s law gives P₂ = P₁V₁/V₂ = 1.5 × 8/2 = 6 atm.' },
  ],
  'quantitative-aptitude-pro': [
    { prompt: 'A sum doubles in 8 years at compound interest compounded annually. In how many years will it become 8 times as large?', options: ['16', '20', '24', '32'], answerIndex: 2, explanation: 'Eight years doubles the sum. Three doublings make it eight times as large, requiring 24 years.' },
    { prompt: 'A can finish a job in 12 days and B in 18 days. They work together for 4 days, then A leaves. How many more days does B need?', options: ['6', '8', '10', '12'], answerIndex: 1, explanation: 'Together they complete 5/36 per day, or 5/9 in four days. The remaining 4/9 takes B 8 days.' },
    { prompt: 'A vessel contains milk and water in the ratio 7:3. After removing 20 L and replacing it with water, the ratio becomes 7:5. What was its initial volume?', options: ['60 L', '100 L', '120 L', '140 L'], answerIndex: 2, explanation: 'Let the original volume be V. The final milk and water quantities are 0.7(V - 20) and 0.3(V - 20) + 20. Their ratio is 7:5, which gives V = 120 L.' },
    { prompt: 'A train 180 m long passes a pole in 9 seconds and a platform in 24 seconds. What is the platform length?', options: ['240 m', '280 m', '300 m', '360 m'], answerIndex: 2, explanation: 'The speed is 20 m/s. In 24 seconds it covers 480 m, so the platform is 480 - 180 = 300 m.' },
    { prompt: 'The average of 8 numbers is 15. If one number, 23, is replaced by x, the average becomes 17. Find x.', options: ['31', '35', '39', '41'], answerIndex: 2, explanation: 'The total rises from 120 to 136, a gain of 16. Thus x = 23 + 16 = 39.' },
    { prompt: 'A trader marks an item 40% above cost and gives successive discounts of 10% and 5%. What is the profit percentage?', options: ['18.5%', '19.7%', '20%', '25%'], answerIndex: 1, explanation: 'The selling-price factor is 1.4 × 0.9 × 0.95 = 1.197, giving 19.7% profit.' },
    { prompt: 'A box has 5 red and 4 blue balls. Two are drawn without replacement. What is the probability they have different colors?', options: ['4/9', '5/9', '1/2', '5/18'], answerIndex: 1, explanation: 'There are 5×4 favorable pairs out of C(9,2)=36 pairs, so the probability is 20/36 = 5/9.' },
    { prompt: 'A 30 L solution is 40% acid. How much water must evaporate to make it 50% acid?', options: ['4 L', '5 L', '6 L', '8 L'], answerIndex: 2, explanation: 'There are 12 L of acid. For 50% concentration, the total volume must be 24 L, so 6 L evaporates.' },
    { prompt: 'The difference between compound and simple interest on a sum for 2 years at 10% annually is ₹50. Find the principal.', options: ['₹4,000', '₹5,000', '₹6,000', '₹10,000'], answerIndex: 1, explanation: 'For two years the difference is P(r/100)² = 0.01P, so P = ₹5,000.' },
    { prompt: 'A boat covers 30 km downstream in 2 hours and the same distance upstream in 3 hours. What is the speed of the stream?', options: ['2 km/h', '2.5 km/h', '3 km/h', '5 km/h'], answerIndex: 1, explanation: 'Downstream speed is 15 and upstream speed is 10 km/h. The stream speed is their half-difference, 2.5 km/h.' },
    { prompt: 'If 3x + 2y = 19 and 2x - y = 1, what is x² + y²?', options: ['25', '29', '34', '41'], answerIndex: 2, explanation: 'Solving gives x = 3 and y = 5; hence x² + y² = 34.' },
    { prompt: 'A and B invest in a business in the ratio 5:6. After 4 months, A withdraws half the investment; B stays for 12 months. What is the profit ratio?', options: ['5:9', '7:9', '8:9', '10:9'], answerIndex: 0, explanation: 'Capital-time weights are A: 5×4 + 2.5×8 = 40 and B: 6×12 = 72, giving 5:9.' },
  ],
  'logical-reasoning-pro': [
    { prompt: 'Six people sit in a row. A is left of B but right of C; D is right of B; E is left of C; F is between C and A. Which order is forced?', options: ['E-C-F-A-B-D', 'C-E-F-A-B-D', 'E-F-C-A-B-D', 'E-C-A-F-B-D'], answerIndex: 0, explanation: 'The constraints give E before C, C before F before A, and A before B before D.' },
    { prompt: 'All analysts are careful. Some careful people are musicians. Which conclusion must follow?', options: ['Some analysts are musicians', 'All musicians are analysts', 'Some musicians are careful', 'No analyst is a musician'], answerIndex: 2, explanation: 'The statement that some careful people are musicians is equivalent to some musicians being careful.' },
    { prompt: 'In a code, each letter is shifted forward by its position in the word (first letter by 1, second by 2, etc.). How is MIND encoded?', options: ['NKQH', 'NJSH', 'OKQH', 'NKQG'], answerIndex: 0, explanation: 'M+1=N, I+2=K, N+3=Q, and D+4=H.' },
    { prompt: 'Find the next term: 2, 6, 15, 31, 56, __.', options: ['82', '90', '92', '96'], answerIndex: 2, explanation: 'The differences are 4, 9, 16, 25; the next difference is 36, giving 92.' },
    { prompt: 'A is the brother of B. B is the daughter of C. D is C’s mother. How is D related to A?', options: ['Mother', 'Aunt', 'Grandmother', 'Sister'], answerIndex: 2, explanation: 'A and B are children of C; D is C’s mother, so D is A’s grandmother.' },
    { prompt: 'Exactly one of P and Q is true. Exactly one of Q and R is true. What follows?', options: ['P and R have the same truth value', 'P and R are both true', 'Q is true', 'All are false'], answerIndex: 0, explanation: 'Both P and R must differ from Q, so P and R share the same truth value.' },
    { prompt: 'A person walks 8 km north, 6 km east, then 8 km south. How far and in which direction are they from the start?', options: ['6 km east', '6 km west', '10 km southeast', '8 km south'], answerIndex: 0, explanation: 'The north and south movements cancel, leaving 6 km east.' },
    { prompt: 'In a group of 60, 35 study French, 30 study German, and 12 study neither. How many study both?', options: ['12', '17', '23', '25'], answerIndex: 1, explanation: 'The union is 48. Inclusion-exclusion gives 35 + 30 - both = 48, so both = 17.' },
    { prompt: 'If 1 January is Monday in a non-leap year, what day is 1 March?', options: ['Wednesday', 'Thursday', 'Friday', 'Saturday'], answerIndex: 1, explanation: 'January and February total 59 days; 59 mod 7 is 3, so Monday advances to Thursday.' },
    { prompt: 'Five books P, Q, R, S, T are stacked. P is above Q; R is below Q; S is above P; T is below R. Which is the only possible top-to-bottom order?', options: ['S-P-Q-R-T', 'P-S-Q-R-T', 'S-P-R-Q-T', 'T-R-Q-P-S'], answerIndex: 0, explanation: 'The constraints require S before P before Q before R before T.' },
    { prompt: 'If the 3rd day of a month is Tuesday, what day is the 23rd?', options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'], answerIndex: 0, explanation: 'The dates differ by 20 days; 20 mod 7 is 6, so Tuesday advances to Monday.' },
    { prompt: 'A, B, C, D each make one statement. Exactly one statement is true: A says “B is true”; B says “C is true”; C says “D is false”; D says “A is false.” Which is consistent?', options: ['A true only', 'B true only', 'C true only', 'D true only'], answerIndex: 3, explanation: 'If D is true, then A is false; A being false makes B false, which makes C false. Thus D is the only true statement.' },
  ],
  'general-aptitude-pro': [
    { prompt: 'A value is increased by 20%, then reduced by 20%, then increased by 25%. What is the net change?', options: ['No change', '20% increase', '20% decrease', '25% increase'], answerIndex: 1, explanation: 'The multipliers are 1.2 × 0.8 × 1.25 = 1.2, so the net change is a 20% increase.' },
    { prompt: 'The average of 12 values is 18. The average of the first 7 is 16 and the last 6 is 21. What is the 7th value?', options: ['18', '20', '21', '22'], answerIndex: 3, explanation: 'The total is 216. The first seven sum to 112 and the last six to 126; their overlap is the 7th value, 22.' },
    { prompt: 'A pipe fills a tank in 6 hours and a leak empties it in 9 hours. Starting empty, how long to fill with both open?', options: ['12 h', '15 h', '18 h', '24 h'], answerIndex: 2, explanation: 'The net rate is 1/6 - 1/9 = 1/18 tank per hour.' },
    { prompt: 'A rectangle’s length is 25% more than its width. If its perimeter is 90 cm, what is its area?', options: ['450 cm²', '500 cm²', '506.25 cm²', '540 cm²'], answerIndex: 1, explanation: 'Let width be w and length 1.25w. Then 4.5w=90, so w=20, length=25, and area=500 cm².' },
    { prompt: 'A and B complete a task in 10 days, B and C in 12 days, and A and C in 15 days. How long would A alone take?', options: ['20 days', '24 days', '30 days', '40 days'], answerIndex: 1, explanation: 'A’s rate is ((1/10 + 1/15 - 1/12)/2) = 1/24 job per day.' },
    { prompt: 'A 40 L mixture contains alcohol and water in a 3:5 ratio. How much alcohol must be added for a 1:1 ratio?', options: ['5 L', '8 L', '10 L', '15 L'], answerIndex: 2, explanation: 'There are 15 L alcohol and 25 L water; adding 10 L alcohol makes both quantities 25 L.' },
    { prompt: 'A number is selected uniformly from 1 to 90. What is the probability it is divisible by 3 or 5 but not both?', options: ['1/3', '7/18', '3/8', '2/5'], answerIndex: 3, explanation: 'There are 30 multiples of 3, 18 of 5, and 6 of both. Exactly one condition holds for 30 + 18 - 2×6 = 36 numbers, so the probability is 36/90 = 2/5.' },
    { prompt: 'An item sold for ₹1,080 after a 10% discount gives a 20% profit. What was its marked price?', options: ['₹1,200', '₹1,250', '₹1,300', '₹1,350'], answerIndex: 0, explanation: 'The marked price is 1080/0.9 = ₹1,200.' },
    { prompt: 'A 180 m train passes a 270 m platform in 18 seconds. What is its speed?', options: ['72 km/h', '81 km/h', '90 km/h', '108 km/h'], answerIndex: 2, explanation: 'It covers 450 m in 18 s, or 25 m/s = 90 km/h.' },
    { prompt: 'If x:y = 3:4 and y:z = 5:6, what is x:z?', options: ['5:8', '15:24', '3:6', '15:20'], answerIndex: 0, explanation: 'Equalize y to 20: x:y = 15:20 and y:z = 20:24, so x:z = 15:24 = 5:8.' },
    { prompt: 'Two fair coins and one fair die are tossed. What is the probability of exactly one head and a die result greater than 4?', options: ['1/12', '1/8', '1/6', '1/4'], answerIndex: 2, explanation: 'Exactly one head has probability 1/2; a result above 4 has probability 1/3, giving 1/6.' },
    { prompt: 'A price is reduced by 15%. By what percentage must it rise to return to its original value?', options: ['15%', '17.65%', '20%', '21.5%'], answerIndex: 1, explanation: 'The required rise is 15/85 × 100 = 17.65%.' },
  ],
  'competitive-exam-pro': [
    { prompt: 'A committee of 3 is selected from 5 men and 4 women. How many committees contain at least one woman?', options: ['64', '74', '80', '84'], answerIndex: 1, explanation: 'Total committees are C(9,3)=84; all-men committees are C(5,3)=10, leaving 74.' },
    { prompt: 'A candidate gets 30% and fails by 24 marks. Another gets 42% and scores 12 above passing. What are the total marks?', options: ['250', '300', '360', '400'], answerIndex: 1, explanation: 'The 12% score difference equals 36 marks, so total marks are 36/0.12 = 300.' },
    { prompt: 'If the ratio of two numbers is 4:7 and their LCM is 252, what is their HCF?', options: ['6', '9', '12', '18'], answerIndex: 1, explanation: 'The numbers are 4k and 7k; their LCM is 28k=252, so k, the HCF, is 9.' },
    { prompt: 'A person travels equal distances at 40 km/h and 60 km/h. What is the average speed?', options: ['48 km/h', '50 km/h', '52 km/h', '54 km/h'], answerIndex: 0, explanation: 'For equal distances the average is the harmonic mean: 2×40×60/(40+60)=48.' },
    { prompt: 'In a code, each letter is replaced by the letter three places after it. How is EXAM encoded?', options: ['HADP', 'HAJP', 'HBDP', 'HADN'], answerIndex: 0, explanation: 'E→H, X→A, A→D, M→P, giving HADP.' },
    { prompt: 'A sum of ₹8,000 earns simple interest of ₹2,400 in 5 years. What annual rate was applied?', options: ['5%', '6%', '7%', '8%'], answerIndex: 1, explanation: 'Rate = 2400×100/(8000×5) = 6% per year.' },
    { prompt: 'A shopkeeper mixes 20 kg of rice at ₹40/kg with 30 kg at ₹55/kg. What is the average cost per kg?', options: ['₹47', '₹48', '₹49', '₹50'], answerIndex: 2, explanation: 'Weighted average = (20×40 + 30×55)/50 = ₹49/kg.' },
    { prompt: 'A person faces north, turns 135° clockwise, then 90° anticlockwise. Which direction do they face?', options: ['Northeast', 'East', 'Southeast', 'South'], answerIndex: 0, explanation: 'The net turn is 45° clockwise from north, which is northeast.' },
    { prompt: 'A 15% discount followed by 10% tax is applied to an item marked ₹2,000. What is the final price?', options: ['₹1,870', '₹1,870.50', '₹1,900', '₹1,950'], answerIndex: 0, explanation: '₹2,000 × 0.85 × 1.10 = ₹1,870.' },
    { prompt: 'Find the least three-digit number that leaves remainder 3 when divided by 5, 6, and 8.', options: ['123', '183', '243', '363'], answerIndex: 0, explanation: 'The LCM is 120. The least three-digit number of the form 120k+3 is 123.' },
    { prompt: 'A and B can complete a task in 16 and 24 days. They work together for 4 days. What fraction remains?', options: ['1/2', '7/12', '2/3', '3/4'], answerIndex: 1, explanation: 'Their combined rate is 5/48 per day, so four days complete 5/12 and leave 7/12.' },
    { prompt: 'The mean of 5 consecutive even integers is 34. What is the largest integer?', options: ['36', '38', '40', '42'], answerIndex: 1, explanation: 'The middle integer is the mean, 34; the five values are 30, 32, 34, 36, 38.' },
  ],
}

export function createPaidPaper(examSlug, variant) {
  const bank = questionBanks[examSlug]
  if (!bank) return null

  const start = ((variant - 1) % bank.length + bank.length) % bank.length
  const questionWindow = Array.from({ length: 10 }, (_, index) => bank[(start + index) % bank.length])
  const orderShift = (variant - 1) % questionWindow.length
  const selected = [
    ...questionWindow.slice(orderShift),
    ...questionWindow.slice(0, orderShift),
  ]
  const id = `${examSlug}-variant-${variant}`
  return {
    id,
    examSlug,
    examTitle: examSlug.replace(/-pro$/, '').replace(/-/g, ' '),
    title: `Pro hard paper · Set ${variant}`,
    description: 'A rotating set of challenging, multi-step questions.',
    durationSeconds: 3600,
    accessType: 'paid',
    difficulty: 'hard',
    questions: selected.map((question, index) => ({
      ...question,
      id: `${id}-question-${index + 1}`,
      options: question.options.map((text, optionIndex) => ({ label: String.fromCharCode(65 + optionIndex), text })),
      marks: 2,
      negativeMarks: 0.5,
    })),
  }
}

export function paidPaperFromId(id) {
  const match = /^(.*-pro)-variant-(\d+)$/.exec(id)
  return match ? createPaidPaper(match[1], Number(match[2])) : null
}
