import type { ReactElement } from 'react';

export default function HomePage(): ReactElement {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">Vita</h1>
      <p className="text-lg leading-7">Your kitchen, on your own server.</p>
      <p className="leading-7 text-muted">
        Recipes, the pantry, meal planning, shopping lists, and the food log
        live in the navigation.
      </p>
    </div>
  );
}
