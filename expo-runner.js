// Polyfills for ES2023 Array methods missing in older Node.js versions (like v18.16.1)
if (!Array.prototype.toReversed) {
  Array.prototype.toReversed = function() {
    return [...this].reverse();
  };
}

if (!Array.prototype.toSorted) {
  Array.prototype.toSorted = function(compareFn) {
    return [...this].sort(compareFn);
  };
}

if (!Array.prototype.toSpliced) {
  Array.prototype.toSpliced = function(start, deleteCount, ...items) {
    const arr = [...this];
    arr.splice(start, deleteCount, ...items);
    return arr;
  };
}

if (!Array.prototype.with) {
  Array.prototype.with = function(index, value) {
    const arr = [...this];
    arr[index] = value;
    return arr;
  };
}

// Polyfill for URL.canParse missing in Node.js < v19.9.0
if (!URL.canParse) {
  URL.canParse = function(url, base) {
    try {
      new URL(url, base);
      return true;
    } catch {
      return false;
    }
  };
}

// Run the original Expo CLI entry point
require('./node_modules/expo/bin/cli');
