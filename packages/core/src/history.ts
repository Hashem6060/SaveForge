/**
 * Linear undo/redo over reversible operations. `perform` carries one out and returns its
 * inverse, e.g. `new History<Edit>((edit) => applyEdit(doc, edit))`.
 */
export class History<Operation> {
  readonly #perform: (operation: Operation) => Operation;
  readonly #undo: Operation[] = [];
  readonly #redo: Operation[] = [];

  constructor(perform: (operation: Operation) => Operation) {
    this.#perform = perform;
  }

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  get canRedo(): boolean {
    return this.#redo.length > 0;
  }

  apply(operation: Operation): void {
    this.#undo.push(this.#perform(operation));
    this.#redo.length = 0;
  }

  undo(): boolean {
    const operation = this.#undo.pop();
    if (operation === undefined) return false;
    this.#redo.push(this.#perform(operation));
    return true;
  }

  redo(): boolean {
    const operation = this.#redo.pop();
    if (operation === undefined) return false;
    this.#undo.push(this.#perform(operation));
    return true;
  }
}
