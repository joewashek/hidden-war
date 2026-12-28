import { defineConfig } from 'vite';

export default defineConfig({
  // Reads the @lib and @playground aliases from tsconfig.json.
  resolve: { tsconfigPaths: true },
});
