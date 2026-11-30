import React from 'react';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFPage } from '../../../app/components/DocumentPreview/PDFPage';

const createFakePage = () => {
  const renderTasks = [];
  const page = {
    view: [0, 0, 600, 800],
    getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale }),
    render: vi.fn(() => {
      let rejectRender;
      const renderTask = {
        promise: new Promise((_resolve, reject) => {
          rejectRender = reject;
        }),
        cancel: vi.fn(() => rejectRender(new Error('Rendering cancelled'))),
      };
      renderTasks.push(renderTask);
      return renderTask;
    }),
  };
  return { page, renderTasks };
};

describe('PDFPage', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
  });

  it('cancels the in-flight render before rendering a new page onto the same canvas', () => {
    const first = createFakePage();
    const second = createFakePage();

    const { rerender } = render(<PDFPage page={first.page} />);
    expect(first.renderTasks).toHaveLength(1);
    expect(first.renderTasks[0].cancel).not.toHaveBeenCalled();

    rerender(<PDFPage page={second.page} />);

    expect(first.renderTasks[0].cancel).toHaveBeenCalledTimes(1);
    expect(second.renderTasks).toHaveLength(1);
    expect(second.renderTasks[0].cancel).not.toHaveBeenCalled();
  });

  it('cancels the in-flight render on unmount', () => {
    const { page, renderTasks } = createFakePage();

    const { unmount } = render(<PDFPage page={page} />);
    unmount();

    expect(renderTasks[0].cancel).toHaveBeenCalledTimes(1);
  });
});
