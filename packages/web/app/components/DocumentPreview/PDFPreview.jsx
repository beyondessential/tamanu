import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';

import styled from 'styled-components';
import { useApi } from '../../api';
import { PDFPage } from './PDFPage';
import { route } from '@tamanu/api-client';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

// Prevent the modal header scrolling away by making the preview scrollable
const PDFDocument = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  height: 75vh;
`;

// Calculate which page we're scrolled to "Page X of Y"
function getScrollPage(element, pageCount) {
  if (!element) {
    return NaN;
  }
  const height = element.scrollHeight - element.clientHeight;
  return element.scrollTop > 0 ? Math.ceil((element.scrollTop / height) * pageCount) : 1;
}

export default function PDFPreview({
  attachmentId,
  pageCount,
  setPageCount,
  scrollPage,
  setScrollPage,
}) {
  const api = useApi();
  const [pages, setPages] = useState([]);

  const scrollRef = useRef(null);

  // Fetch raw PDF data from tamanu api
  // Pass data to PDF loader and generate pages
  useEffect(() => {
    if (!attachmentId) {
      return;
    }
    let isStale = false;
    let loadingTask = null;
    (async () => {
      const { data } = await api.get(route('attachment/:attachmentId', { attachmentId }), {
        base64: true,
      });
      if (isStale) {
        return;
      }
      const raw = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      loadingTask = pdfjsLib.getDocument(raw);
      const loadedPdf = await loadingTask.promise;
      const loadedPages = [];
      for (let pageIndex = 0; pageIndex < loadedPdf.numPages; ++pageIndex) {
        loadedPages.push(await loadedPdf.getPage(pageIndex + 1));
      }
      if (isStale) {
        return;
      }
      setPageCount(loadedPdf.numPages);
      setPages(loadedPages);
    })().catch(error => {
      if (!isStale) {
        throw error;
      }
    });

    return () => {
      isStale = true;
      loadingTask?.destroy();
    };
  }, [attachmentId, api, setPageCount]);

  // Listen for scroll events
  // Approximate current page number from scroll percent
  useEffect(() => {
    const node = scrollRef.current;
    const reportScroll = e => {
      setScrollPage(getScrollPage(e.target, pageCount));
    };
    if (node !== null) {
      node.addEventListener('scroll', reportScroll, { passive: true });
      if (Number.isNaN(scrollPage)) {
        setScrollPage(getScrollPage(node, pageCount));
      }
    }
    return () => {
      if (node !== null) {
        node.removeEventListener('scroll', reportScroll);
      }
    };
  }, [scrollPage, setScrollPage, pageCount]);

  return (
    <PDFDocument ref={scrollRef} data-testid="pdfdocument-qcy9">
      {pages.map((p, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <PDFPage page={p} key={i} parentRef={scrollRef} data-testid={`pdfpage-l9ek-${i}`} />
      ))}
    </PDFDocument>
  );
}
