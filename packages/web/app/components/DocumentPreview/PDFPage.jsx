import React, { useEffect, useRef } from 'react';
import styled from 'styled-components';

const WIDTH_MAX = 0.9;

const Page = styled.canvas`
  margin-bottom: 20px;
`;

export function PDFPage({ page, parentRef }) {
  const canvasRef = useRef();

  useEffect(() => {
    if (!page) {
      return;
    }
    const [, , pageWidth] = page.view;
    const canvas = canvasRef.current;
    let scale = 1;
    if (parentRef?.current) {
      scale = (parentRef.current.clientWidth / pageWidth) * WIDTH_MAX;
    }
    const viewport = page.getViewport({ scale });
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    const renderContext = {
      canvasContext: canvas.getContext('2d'),
      viewport,
    };
    const renderTask = page.render(renderContext);
    let isCancelled = false;
    renderTask.promise.catch(error => {
      // Cancelling (below) rejects the render; only a render we still care about should surface
      if (!isCancelled) {
        throw error;
      }
    });

    // pdf.js cannot draw two renders onto one canvas. Without cancelling, a re-render resizes the
    // canvas mid-draw, which drops pdf.js's y-flip transform and leaves the page upside down.
    return () => {
      isCancelled = true;
      renderTask.cancel();
    };
  }, [page, parentRef]);

  return <Page ref={canvasRef} data-testid="page-jwi7" />;
}
