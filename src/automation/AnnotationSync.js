// Keeps generated annotations consistent with direct edits (design.md §6.5).
// The rules run inside the command that triggered them, so undo reverts them together.

import CommandInterceptor from 'diagram-js/lib/command/CommandInterceptor';
import { canHaveLevel, findGeneratedAnnotation, isGeneratedAnnotation } from './model.js';

export default class AnnotationSync extends CommandInterceptor {
  static $inject = ['eventBus', 'modeling', 'elementRegistry'];

  constructor(eventBus, modeling, elementRegistry) {
    super(eventBus);
    // `true` (unwrap): the listeners get the command context, not the event.

    // Deleting a step deletes its generated annotation; bpmn-js would leave it orphaned.
    this.preExecute('shape.delete', ({ shape }) => {
      if (!canHaveLevel(shape)) return;
      const annotation = findGeneratedAnnotation(shape);
      if (annotation && elementRegistry.get(annotation.id)) modeling.removeShape(annotation);
    }, true);

    // Text typed by the user is theirs: the annotation stops being generated.
    this.postExecute('element.updateLabel', ({ element, oldLabel, newLabel }) => {
      if (isGeneratedAnnotation(element) && oldLabel !== newLabel) {
        modeling.updateProperties(element, { 'auto:generated': undefined });
      }
    }, true);
  }
}
