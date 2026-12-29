'use client';

import {
  Button,
  FormMarkerProvider,
  FormRequiredLegend,
  IconButton,
  Input,
  PageHeader,
  SectionHeader,
  Select,
  Textarea,
} from '@vita/ui';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useUnsavedWork } from '../../components/unsaved-work';
import { RecipeFoodField } from './recipe-food-field';
import { expandUnicodeFractions } from './recipe-amount';
import {
  applyIngredientChoice,
  blankHeading,
  EXTRA_TIME_NAME_SUGGESTIONS,
  extraTimeFieldId,
  headingFieldId,
  headingOrdinal,
  ingredientFieldId,
  ingredientOrdinal,
  insertHeadingBeforeTrailing,
  isHeadingRow,
  isTrailingBlankExtraTime,
  isTrailingBlankIngredient,
  isTrailingBlankStep,
  moveRecipeRow,
  stepFieldId,
  stepOrdinal,
  unitOptionsFor,
  withTrailingBlankRows,
  type HeadingFormRow,
  type RecipeFormErrorMap,
  type RecipeFormValues,
} from './recipe-form-state';

const fieldClassName =
  'mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-3 text-base text-foreground';

const secondaryLinkClass =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-line bg-surface px-4 text-base font-medium text-foreground no-underline';

export function RecipeForm({
  title,
  recipeId = null,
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
  recipeId?: string | null;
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
  const pendingFocusKey = useRef<string | null>(null);

  useEffect(() => {
    const key = pendingFocusKey.current;
    if (key === null) {
      return;
    }
    const field = document.getElementById(headingFieldId(key));
    if (field instanceof HTMLElement) {
      field.focus();
      pendingFocusKey.current = null;
    }
  }, [values.ingredients, values.steps]);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSubmit();
  }

  function change(next: RecipeFormValues): void {
    onChange(withTrailingBlankRows(next));
  }

  const lastMovableIngredient = lastMovableIndex(values.ingredients, (index) =>
    isTrailingBlankIngredient(values.ingredients, index),
  );
  const lastMovableStep = lastMovableIndex(values.steps, (index) =>
    isTrailingBlankStep(values.steps, index),
  );

  return (
    <FormMarkerProvider mode="required">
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
        <FormRequiredLegend />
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
            change({ ...values, title: titleValue });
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
            change({ ...values, description });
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
              change({ ...values, prepMinutes });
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
              change({ ...values, cookMinutes });
            }}
          />
        </div>
        <section aria-label="Other times" className="flex flex-col gap-4">
          <SectionHeader
            title="Other times"
            description="Optional named times such as marinating, chilling, or resting. Leave a row blank to skip it."
            error={errors.extraTimesSection}
          />
          <datalist id="recipe-extra-time-names">
            {EXTRA_TIME_NAME_SUGGESTIONS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <ul className="flex flex-col gap-3">
            {(values.extraTimes ?? []).map((row, index) => {
              const position = index + 1;
              const trailingBlank = isTrailingBlankExtraTime(
                values.extraTimes ?? [],
                index,
              );
              const fieldErrors = errors.extraTimes[row.key];
              return (
                <li
                  key={row.key}
                  aria-label={`Extra time ${position}`}
                  className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex flex-wrap gap-2">
                    <IconButton
                      label={`Remove extra time ${position}`}
                      icon={Trash2}
                      variant="danger"
                      disabled={pending || trailingBlank}
                      onClick={() => {
                        change({
                          ...values,
                          extraTimes: values.extraTimes.filter(
                            (item) => item.key !== row.key,
                          ),
                        });
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      id={extraTimeFieldId(row.key, 'name')}
                      label={`Name for extra time ${position}`}
                      value={row.name}
                      disabled={pending}
                      error={fieldErrors?.name}
                      list="recipe-extra-time-names"
                      description="Marinate, Chill, Rise, Rest, Soak, or a custom name."
                      onChange={(name) => {
                        change({
                          ...values,
                          extraTimes: values.extraTimes.map((item) =>
                            item.key === row.key ? { ...item, name } : item,
                          ),
                        });
                      }}
                    />
                    <Input
                      id={extraTimeFieldId(row.key, 'minutes')}
                      label={`Minutes for extra time ${position}`}
                      value={row.minutes}
                      disabled={pending}
                      error={fieldErrors?.minutes}
                      inputMode="numeric"
                      description="Whole minutes."
                      onChange={(minutes) => {
                        change({
                          ...values,
                          extraTimes: values.extraTimes.map((item) =>
                            item.key === row.key ? { ...item, minutes } : item,
                          ),
                        });
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            id="recipe-servings"
            label="Servings"
            value={values.servings}
            required
            disabled={pending}
            error={errors.servings}
            description="A number or fraction, such as 1 1/2."
            onChange={(servings) => {
              change({ ...values, servings });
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
            change({ ...values, sourceUrl });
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
              change({ ...values, unitSystem });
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
            change({ ...values, tags });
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
            description="Search the food catalog or saved recipes, or type a name to save free text. Sub-recipe amounts use batches or servings."
            error={errors.ingredientsSection}
          />
          <ul className="flex flex-col gap-4">
            {values.ingredients.map((row, index) => {
              const fieldErrors = errors.ingredients[row.key];
              if (isHeadingRow(row)) {
                const group = headingOrdinal(values.ingredients, index);
                return (
                  <HeadingCard
                    key={row.key}
                    listLabel="ingredient"
                    group={group}
                    row={row}
                    pending={pending}
                    error={fieldErrors?.name}
                    canMoveUp={index > 0}
                    canMoveDown={index < lastMovableIngredient}
                    onRename={(name) => {
                      change({
                        ...values,
                        ingredients: values.ingredients.map((item) =>
                          item.key === row.key && isHeadingRow(item)
                            ? { ...item, name }
                            : item,
                        ),
                      });
                    }}
                    onMove={(direction) => {
                      change({
                        ...values,
                        ingredients: moveRecipeRow(
                          values.ingredients,
                          index,
                          direction,
                        ),
                      });
                    }}
                    onRemove={() => {
                      change({
                        ...values,
                        ingredients: values.ingredients.filter(
                          (item) => item.key !== row.key,
                        ),
                      });
                    }}
                  />
                );
              }
              const position = ingredientOrdinal(values.ingredients, index);
              const trailingBlank = isTrailingBlankIngredient(
                values.ingredients,
                index,
              );
              const rowContext = `for ingredient ${position}`;
              return (
                <li
                  key={row.key}
                  aria-label={`Ingredient ${position}`}
                  className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3"
                >
                  <FormMarkerProvider
                    mode={trailingBlank ? 'none' : 'optional'}
                  >
                    <div className="flex flex-wrap gap-2">
                      <IconButton
                        label={`Move ingredient ${position} up`}
                        icon={ChevronUp}
                        disabled={pending || trailingBlank || index === 0}
                        onClick={() => {
                          change({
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
                          pending ||
                          trailingBlank ||
                          index >= lastMovableIngredient
                        }
                        onClick={() => {
                          change({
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
                        disabled={pending || trailingBlank}
                        onClick={() => {
                          change({
                            ...values,
                            ingredients: values.ingredients.filter(
                              (item) => item.key !== row.key,
                            ),
                          });
                        }}
                      />
                    </div>
                    <RecipeFoodField
                      id={ingredientFieldId(row.key, 'name')}
                      label="Ingredient"
                      labelContext={`${position}`}
                      name={row.name}
                      foodId={row.foodId}
                      subRecipeId={row.subRecipeId}
                      excludeRecipeId={recipeId}
                      error={fieldErrors?.name}
                      required={!trailingBlank}
                      onChange={(next) => {
                        change({
                          ...values,
                          ingredients: values.ingredients.map((item) =>
                            item.key === row.key && !isHeadingRow(item)
                              ? applyIngredientChoice(item, next)
                              : item,
                          ),
                        });
                      }}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <Input
                          id={ingredientFieldId(row.key, 'quantity')}
                          label="Quantity"
                          labelContext={rowContext}
                          value={row.quantity}
                          required={!trailingBlank}
                          disabled={pending}
                          error={fieldErrors?.quantity}
                          placeholder="1 1/2"
                          onChange={(quantity) => {
                            const ascii = expandUnicodeFractions(quantity);
                            change({
                              ...values,
                              ingredients: values.ingredients.map((item) =>
                                item.key === row.key && !isHeadingRow(item)
                                  ? { ...item, quantity: ascii }
                                  : item,
                              ),
                            });
                          }}
                        />
                      </div>
                      <div className="min-w-0">
                        <Select
                          id={ingredientFieldId(row.key, 'unit')}
                          label="Unit"
                          labelContext={rowContext}
                          value={row.unit}
                          required={!trailingBlank}
                          disabled={pending}
                          error={fieldErrors?.unit}
                          placeholder="Choose a unit"
                          options={unitOptionsFor(
                            row.unit,
                            row.subRecipeId !== null,
                          )}
                          description={
                            row.subRecipeId === null
                              ? undefined
                              : 'Use batches or servings of the linked recipe.'
                          }
                          onChange={(unit) => {
                            change({
                              ...values,
                              ingredients: values.ingredients.map((item) =>
                                item.key === row.key && !isHeadingRow(item)
                                  ? { ...item, unit }
                                  : item,
                              ),
                            });
                          }}
                        />
                      </div>
                    </div>
                    <SubRecipeLink row={row} />
                    <Textarea
                      id={ingredientFieldId(row.key, 'note')}
                      label="Note"
                      labelContext={rowContext}
                      value={row.note}
                      disabled={pending}
                      error={fieldErrors?.note}
                      rows={2}
                      autoGrow
                      onChange={(noteText) => {
                        change({
                          ...values,
                          ingredients: values.ingredients.map((item) =>
                            item.key === row.key && !isHeadingRow(item)
                              ? { ...item, note: noteText }
                              : item,
                          ),
                        });
                      }}
                    />
                  </FormMarkerProvider>
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            aria-label="Add ingredient group"
            onClick={() => {
              const heading = blankHeading('ing');
              pendingFocusKey.current = heading.key;
              change({
                ...values,
                ingredients: insertHeadingBeforeTrailing(
                  values.ingredients,
                  heading,
                  isTrailingBlankIngredient,
                ),
              });
            }}
          >
            Add group
          </Button>
        </section>
        <section aria-label="Steps" className="flex flex-col gap-4">
          <SectionHeader title="Steps" error={errors.stepsSection} />
          <ol className="flex flex-col gap-4">
            {values.steps.map((row, index) => {
              if (isHeadingRow(row)) {
                const group = headingOrdinal(values.steps, index);
                return (
                  <HeadingCard
                    key={row.key}
                    listLabel="step"
                    group={group}
                    row={row}
                    pending={pending}
                    error={errors.steps[row.key]?.text}
                    canMoveUp={index > 0}
                    canMoveDown={index < lastMovableStep}
                    onRename={(name) => {
                      change({
                        ...values,
                        steps: values.steps.map((item) =>
                          item.key === row.key && isHeadingRow(item)
                            ? { ...item, name }
                            : item,
                        ),
                      });
                    }}
                    onMove={(direction) => {
                      change({
                        ...values,
                        steps: moveRecipeRow(values.steps, index, direction),
                      });
                    }}
                    onRemove={() => {
                      change({
                        ...values,
                        steps: values.steps.filter(
                          (item) => item.key !== row.key,
                        ),
                      });
                    }}
                  />
                );
              }
              const position = stepOrdinal(values.steps, index);
              const trailingBlank = isTrailingBlankStep(values.steps, index);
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
                      disabled={pending || trailingBlank || index === 0}
                      onClick={() => {
                        change({
                          ...values,
                          steps: moveRecipeRow(values.steps, index, -1),
                        });
                      }}
                    />
                    <IconButton
                      label={`Move step ${position} down`}
                      icon={ChevronDown}
                      disabled={
                        pending || trailingBlank || index >= lastMovableStep
                      }
                      onClick={() => {
                        change({
                          ...values,
                          steps: moveRecipeRow(values.steps, index, 1),
                        });
                      }}
                    />
                    <IconButton
                      label={`Remove step ${position}`}
                      icon={Trash2}
                      variant="danger"
                      disabled={pending || trailingBlank}
                      onClick={() => {
                        change({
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
                      change({
                        ...values,
                        steps: values.steps.map((item) =>
                          item.key === row.key && !isHeadingRow(item)
                            ? { ...item, text }
                            : item,
                        ),
                      });
                    }}
                  />
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            aria-label="Add step group"
            onClick={() => {
              const heading = blankHeading('step');
              pendingFocusKey.current = heading.key;
              change({
                ...values,
                steps: insertHeadingBeforeTrailing(
                  values.steps,
                  heading,
                  isTrailingBlankStep,
                ),
              });
            }}
          >
            Add group
          </Button>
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
    </FormMarkerProvider>
  );
}

function SubRecipeLink({
  row,
}: {
  row: {
    subRecipeId: string | null;
    subRecipeAvailable: boolean | null;
    name: string;
  };
}): ReactElement | null {
  if (row.subRecipeId === null) {
    return null;
  }
  if (row.subRecipeAvailable === false) {
    return (
      <p role="status" className="text-sm text-muted">
        This sub-recipe is unavailable.
      </p>
    );
  }
  const label =
    row.name.trim() === '' ? 'View linked recipe' : `View ${row.name.trim()}`;
  return (
    <p>
      <Link
        href={`/recipes/${row.subRecipeId}`}
        className="inline-flex min-h-[44px] items-center underline"
      >
        {label}
      </Link>
    </p>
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

function HeadingCard({
  listLabel,
  group,
  row,
  pending,
  error,
  canMoveUp,
  canMoveDown,
  onRename,
  onMove,
  onRemove,
}: {
  listLabel: 'ingredient' | 'step';
  group: number;
  row: HeadingFormRow;
  pending: boolean;
  error?: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onRename: (name: string) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}): ReactElement {
  const title = `${listLabel === 'ingredient' ? 'Ingredient' : 'Step'} group ${group}`;
  return (
    <li
      aria-label={title}
      className="flex flex-col gap-3 rounded-lg border border-line bg-background p-3"
    >
      <div className="flex flex-wrap gap-2">
        <IconButton
          label={`Move ${title.toLowerCase()} up`}
          icon={ChevronUp}
          disabled={pending || !canMoveUp}
          onClick={() => {
            onMove(-1);
          }}
        />
        <IconButton
          label={`Move ${title.toLowerCase()} down`}
          icon={ChevronDown}
          disabled={pending || !canMoveDown}
          onClick={() => {
            onMove(1);
          }}
        />
        <IconButton
          label={`Remove ${title.toLowerCase()}`}
          icon={Trash2}
          variant="danger"
          disabled={pending}
          onClick={onRemove}
        />
      </div>
      <Input
        id={headingFieldId(row.key)}
        label={`${title} name`}
        value={row.name}
        disabled={pending}
        error={error}
        description="Rows below this heading belong to the group until the next heading."
        onChange={onRename}
      />
    </li>
  );
}

function lastMovableIndex<T>(
  rows: readonly T[],
  isTrailingBlank: (index: number) => boolean,
): number {
  if (rows.length === 0) {
    return -1;
  }
  return isTrailingBlank(rows.length - 1) ? rows.length - 2 : rows.length - 1;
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
