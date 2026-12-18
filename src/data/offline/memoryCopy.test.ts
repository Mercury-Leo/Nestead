// @vitest-environment node
import { memoryCopies, memoryShelf } from './memoryCopy';
import { runSavedCopyCases } from './savedCopy.cases';

runSavedCopyCases('memory', () => {
  const shelf = memoryShelf();
  return (shape = 'shape-1') => memoryCopies(shelf, shape);
});
