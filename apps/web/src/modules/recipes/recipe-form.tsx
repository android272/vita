'use client';

import {
  Button,
  Icon,
  IconButton,
  Input,
  PageHeader,
  SectionHeader,
  Select,
  Textarea,
} from '@vita/ui';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactElement, type ReactNode } from 'react';
import { useUnsavedWork } from '../../components/unsaved-work';
import { RecipeFoodField } from './recipe-food-field';
import {
  MAX_INGREDIENTS,
  MAX_STEPS,
  blankIngredient,
  blankStep,
  ingredientFieldId,
  moveRecipeRow,
  stepFieldId,
  unitOptionsFor,
  type RecipeFormErrorMap,
  type RecipeFormValues,
} from './recipe-form-state';

const fieldClassName =
  'mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-3 text-base text-foreground';

const secondaryLinkClass =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-line bg-surface px-4 text-base font-medium text-foreground no-underline';

export function RecipeForm({
  title,
  values,
  errors,
  pending,
  dirty,
  note,
  previewUrl,
  photoName,
  photoError,
  existingPhotoUrl,
  extraActions,
  onChange,
  onSubmit,
  onDiscard,
  onPhotoFile,
  onRemovePhoto,
  onKeepPhoto,
}: {
  title: string;
  values: RecipeFormValues;
  errors: RecipeFormErrorMap;
  pending: boolean;
  dirty: boolean;
  note: string | null;
  previewUrl: string | null;
  photoName: string | null;
  photoError?: string;
  existingPhotoUrl: string | null;
  extraActions?: ReactNode;
  onChange: (values: RecipeFormValues) => void;
  onSubmit: () => void;
  onDiscard: () => void;
  onPhotoFile: (file: File | null) => void;
  onRemovePhoto: () => void;
  onKeepPhoto: () => void;
}): ReactElement {
  const showExisting =
    previewUrl === null && existingPhotoUrl !== null && !values.removePhoto;
  const showPreview = previewUrl !== null;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form
      aria-label="Recipe form"
      aria-busy={pending}
      className="mx-auto flex w-full max-w-3xl flex-col gap-6"
      noValidate
      onSubmit={submit}
    >
      <PageHeader
        title={title}
        description="Save a household recipe. Quantities accept fractions such as 1 1/2."
        error={errors.form}
        actions={<LeaveLink href="/recipes">All recipes</LeaveLink>}
      />
      {note === null ? null : (
        <p role="status" className="text-muted">
          {note}
        </p>
      )}
      <Input
        id="recipe-title"
        label="Title"
        value={values.title}
        required
        disabled={pending}
        error={errors.title}
        onChange={(titleValue) => {
          onChange({ ...values, title: titleValue });
        }}
      />
      <Textarea
        id="recipe-description"
        label="Description"
        value={values.description}
        disabled={pending}
        error={errors.description}
        description="Line breaks are saved as spaces."
        rows={4}
        onChange={(description) => {
          onChange({ ...values, description });
        }}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input
          id="recipe-prep"
          label="Prep minutes"
          value={values.prepMinutes}
          disabled={pending}
          error={errors.prepMinutes}
          inputMode="numeric"
          description="Whole minutes. Leave blank to skip."
          onChange={(prepMinutes) => {
            onChange({ ...values, prepMinutes });
          }}
        />
        <Input
          id="recipe-cook"
          label="Cook minutes"
          value={values.cookMinutes}
          disabled={pending}
          error={errors.cookMinutes}
          inputMode="numeric"
          description="Whole minutes. Leave blank to skip."
          onChange={(cookMinutes) => {
            onChange({ ...values, cookMinutes });
          }}
        />
        <Input
          id="recipe-servings"
          label="Servings"
          value={values.servings}
          required
          disabled={pending}
          error={errors.servings}
          description="A number or fraction, such as 1 1/2."
          onChange={(servings) => {
            onChange({ ...values, servings });
          }}
        />
      </div>
      <Input
        id="recipe-source"
        label="Source URL"
        type="url"
        value={values.sourceUrl}
        disabled={pending}
        error={errors.sourceUrl}
        description="Optional http or https link."
        onChange={(sourceUrl) => {
          onChange({ ...values, sourceUrl });
        }}
      />
      <Select
        id="recipe-unit-system"
        label="Unit system"
        value={values.unitSystem}
        disabled={pending}
        description="Household default inherits the recipes module, then the instance."
        options={[
          { value: '', label: 'Household default' },
          { value: 'IMPERIAL', label: 'Imperial' },
          { value: 'METRIC', label: 'Metric' },
        ]}
        onChange={(unitSystem) => {
          if (
            unitSystem === '' ||
            unitSystem === 'IMPERIAL' ||
            unitSystem === 'METRIC'
          ) {
            onChange({ ...values, unitSystem });
          }
        }}
      />
      <Input
        id="recipe-tags"
        label="Tags"
        value={values.tags}
        disabled={pending}
        error={errors.tags}
        description="Separate tags with commas."
        onChange={(tags) => {
          onChange({ ...values, tags });
        }}
      />
      <section aria-label="Photo" className="flex flex-col gap-3">
        <SectionHeader
          title="Photo"
          description="JPEG, PNG, or WebP, up to 10 MB."
          error={photoError}
        />
        {previewUrl !== null ? (
          <PhotoPreview src={previewUrl} caption={photoName ?? 'New photo'} />
        ) : null}
        {showExisting && existingPhotoUrl !== null ? (
          <PhotoPreview src={existingPhotoUrl} caption="Current photo" />
        ) : null}
        {values.removePhoto && previewUrl === null ? (
          <p role="status">Photo will be removed when you save.</p>
        ) : null}
        <label htmlFor="recipe-photo" className="text-sm font-medium">
          {showExisting || showPreview ? 'Replace photo' : 'Photo'}
          <input
            id="recipe-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={pending}
            className={fieldClassName}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              onPhotoFile(file);
            }}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {previewUrl !== null ||
          (existingPhotoUrl !== null && !values.removePhoto) ? (
            <Button
              type="button"
              variant="danger"
              disabled={pending}
              onClick={onRemovePhoto}
            >
              Remove photo
            </Button>
          ) : null}
          {values.removePhoto && previewUrl === null ? (
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={onKeepPhoto}
            >
              Keep photo
            </Button>
          ) : null}
        </div>
      </section>
      <section aria-label="Ingredients" className="flex flex-col gap-4">
        <SectionHeader
          title="Ingredients"
          description="Search the food catalog, or type a name to save free text."
          error={errors.ingredientsSection}
          actions={
            <Button
              type="button"
              variant="secondary"
              disabled={pending || values.ingredients.length >= MAX_INGREDIENTS}
              onClick={() => {
                onChange({
                  ...values,
                  ingredients: [...values.ingredients, blankIngredient()],
                });
              }}
            >
              <Icon icon={Plus} size={20} />
              Add ingredient
            </Button>
          }
        />
        {values.ingredients.length === 0 ? (
          <p role="status" className="text-muted">
            No ingredients yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {values.ingredients.map((row, index) => {
              const fieldErrors = errors.ingredients[row.key];
              const position = index + 1;
              return (
                <li
                  key={row.key}
                  aria-label={`Ingredient ${position}`}
                  className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex flex-wrap gap-2">
                    <IconButton
                      label={`Move ingredient ${position} up`}
                      icon={ChevronUp}
                      disabled={pending || index === 0}
                      onClick={() => {
                        onChange({
                          ...values,
                          ingredients: moveRecipeRow(
                            values.ingredients,
                            index,
                            -1,
                          ),
                        });
                      }}
                    />
                    <IconButton
                      label={`Move ingredient ${position} down`}
                      icon={ChevronDown}
                      disabled={
                        pending || index === values.ingredients.length - 1
                      }
                      onClick={() => {
                        onChange({
                          ...values,
                          ingredients: moveRecipeRow(
                            values.ingredients,
                            index,
                            1,
                          ),
                        });
                      }}
                    />
                    <IconButton
                      label={`Remove ingredient ${position}`}
                      icon={Trash2}
                      variant="danger"
                      disabled={pending}
                      onClick={() => {
                        onChange({
                          ...values,
                          ingredients: values.ingredients.filter(
                            (item) => item.key !== row.key,
                          ),
                        });
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      id={ingredientFieldId(row.key, 'quantity')}
                      label={`Quantity for ingredient ${position}`}
                      value={row.quantity}
                      required
                      disabled={pending}
                      error={fieldErrors?.quantity}
                      description="1 1/2, 3/4, 0.5, or 2."
                      onChange={(quantity) => {
                        onChange({
                          ...values,
                          ingredients: values.ingredients.map((item) =>
                            item.key === row.key ? { ...item, quantity } : item,
                          ),
                        });
                      }}
                    />
                    <Select
                      id={ingredientFieldId(row.key, 'unit')}
                      label={`Unit for ingredient ${position}`}
                      value={row.unit}
                      required
                      disabled={pending}
                      error={fieldErrors?.unit}
                      placeholder="Choose a unit"
                      options={unitOptionsFor(row.unit)}
                      onChange={(unit) => {
                        onChange({
                          ...values,
                          ingredients: values.ingredients.map((item) =>
                            item.key === row.key ? { ...item, unit } : item,
                          ),
                        });
                      }}
                    />
                  </div>
                  <RecipeFoodField
                    id={ingredientFieldId(row.key, 'name')}
                    label={`Ingredient ${position}`}
                    name={row.name}
                    foodId={row.foodId}
                    error={fieldErrors?.name}
                    onChange={(next) => {
                      onChange({
                        ...values,
                        ingredients: values.ingredients.map((item) =>
                          item.key === row.key ? { ...item, ...next } : item,
                        ),
                      });
                    }}
                  />
                  <Input
                    id={ingredientFieldId(row.key, 'note')}
                    label={`Note for ingredient ${position}`}
                    value={row.note}
                    disabled={pending}
                    error={fieldErrors?.note}
                    onChange={(noteText) => {
                      onChange({
                        ...values,
                        ingredients: values.ingredients.map((item) =>
                          item.key === row.key
                            ? { ...item, note: noteText }
                            : item,
                        ),
                      });
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section aria-label="Steps" className="flex flex-col gap-4">
        <SectionHeader
          title="Steps"
          error={errors.stepsSection}
          actions={
            <Button
              type="button"
              variant="secondary"
              disabled={pending || values.steps.length >= MAX_STEPS}
              onClick={() => {
                onChange({ ...values, steps: [...values.steps, blankStep()] });
              }}
            >
              <Icon icon={Plus} size={20} />
              Add step
            </Button>
          }
        />
        {values.steps.length === 0 ? (
          <p role="status" className="text-muted">
            No steps yet.
          </p>
        ) : (
          <ol className="flex flex-col gap-4">
            {values.steps.map((row, index) => {
              const position = index + 1;
              return (
                <li
                  key={row.key}
                  aria-label={`Step ${position}`}
                  className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex flex-wrap gap-2">
                    <IconButton
                      label={`Move step ${position} up`}
                      icon={ChevronUp}
                      disabled={pending || index === 0}
                      onClick={() => {
                        onChange({
                          ...values,
                          steps: moveRecipeRow(values.steps, index, -1),
                        });
                      }}
                    />
                    <IconButton
                      label={`Move step ${position} down`}
                      icon={ChevronDown}
                      disabled={pending || index === values.steps.length - 1}
                      onClick={() => {
                        onChange({
                          ...values,
                          steps: moveRecipeRow(values.steps, index, 1),
                        });
                      }}
                    />
                    <IconButton
                      label={`Remove step ${position}`}
                      icon={Trash2}
                      variant="danger"
                      disabled={pending}
                      onClick={() => {
                        onChange({
                          ...values,
                          steps: values.steps.filter(
                            (item) => item.key !== row.key,
                          ),
                        });
                      }}
                    />
                  </div>
                  <Input
                    id={stepFieldId(row.key)}
                    label={`Step ${position}`}
                    value={row.text}
                    disabled={pending}
                    error={errors.steps[row.key]?.text}
                    onChange={(text) => {
                      onChange({
                        ...values,
                        steps: values.steps.map((item) =>
                          item.key === row.key ? { ...item, text } : item,
                        ),
                      });
                    }}
                  />
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" pending={pending}>
          Save recipe
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={pending || !dirty}
          onClick={onDiscard}
        >
          Discard draft
        </Button>
        {extraActions}
      </div>
    </form>
  );
}

function LeaveLink({
  href,
  children,
}: {
  href: string;
  children: string;
}): ReactElement {
  const router = useRouter();
  const unsaved = useUnsavedWork();
  return (
    <a
      href={href}
      className={secondaryLinkClass}
      onClick={(event) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        ) {
          return;
        }
        event.preventDefault();
        void unsaved.confirmLeave('navigate').then((allowed) => {
          if (allowed) {
            router.push(href);
          }
        });
      }}
    >
      {children}
    </a>
  );
}

function PhotoPreview({
  src,
  caption,
}: {
  src: string;
  caption: string;
}): ReactElement {
  return (
    <figure className="flex flex-col gap-2">
      {/* The session cookie authorizes this API file route. next/image would not send it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="max-h-64 w-full rounded-lg border border-line object-cover"
      />
      <figcaption className="text-sm text-muted">{caption}</figcaption>
    </figure>
  );
}
