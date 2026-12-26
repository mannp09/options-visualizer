// Keeps a row of equal boxes readable when their anchors are too close together.

/** Push centers apart until none overlap, moving each as little as possible. */
export function spread(centers, width) {
  const groups = [];
  for (const center of centers) {
    groups.push({ sum: center, count: 1 });
    while (groups.length > 1) {
      const [a, b] = groups.slice(-2);
      const reach = ((a.count + b.count) / 2) * width;
      if (b.sum / b.count - a.sum / a.count >= reach) break;
      groups.splice(-2, 2, { sum: a.sum + b.sum, count: a.count + b.count });
    }
  }
  return groups.flatMap(({ sum, count }) => Array.from({ length: count }, (_, i) => sum / count + (i - (count - 1) / 2) * width));
}

