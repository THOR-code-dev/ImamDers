// Polyfill for Array.prototype.toReversed (Node v18 compatibility)
if (!Array.prototype.toReversed) {
  Array.prototype.toReversed = function() {
    return [...this].reverse();
  };
}
