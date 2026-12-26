// The standard normal distribution.

const ROOT_TWO_PI = Math.sqrt(2 * Math.PI);

export const density = (x) => Math.exp(-0.5 * x * x) / ROOT_TWO_PI;

// Hart's rational approximation as given by West (2005), "Better approximations
// to cumulative normal functions". Good to about 15 digits, which matters here:
// the Greeks are checked against finite differences of these values.
const TOP = [0.0352624965998911, 0.700383064443688, 6.37396220353165, 33.912866078383, 112.079291497871, 221.213596169931, 220.206867912376];
const BOTTOM = [0.0883883476483184, 1.75566716318264, 16.064177579207, 86.7807322029461, 296.564248779674, 637.333633378831, 793.826512519948, 440.413735824752];

const polynomial = (terms, x) => terms.reduce((sum, term) => sum * x + term, 0);

/** Chance that a standard normal draw lands below x. */
export function cumulative(x) {
  const z = Math.abs(x);
  let tail = 0;
  if (z < 7.07106781186547) {
    tail = (Math.exp(-0.5 * z * z) * polynomial(TOP, z)) / polynomial(BOTTOM, z);
  } else if (z < 37) {
    tail = density(z) / (z + 1 / (z + 2 / (z + 3 / (z + 4 / (z + 0.65)))));
  }
  return x > 0 ? 1 - tail : tail;
}
