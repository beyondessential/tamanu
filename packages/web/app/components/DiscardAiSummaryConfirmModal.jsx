import React from 'react';
import styled from 'styled-components';

import { Button } from '@tamanu/ui-components';

import { Colors } from '../constants';
import { ConfirmModal } from './ConfirmModal';
import { TranslatedText } from './Translation/TranslatedText';

const Content = styled.p`
  max-width: 374px;
  margin: 0 auto;
  padding: 72px 0;
  color: ${Colors.darkestText};
  font-size: 14px;
  line-height: 18px;
`;

export const DiscardAiSummaryConfirmModal = ({
  title,
  subText,
  open,
  onCancel,
  onConfirm,
  isDiscarding,
  confirmButtonText = <TranslatedText stringId="general.action.discard" fallback="Discard" />,
}) => (
  <ConfirmModal
    open={open}
    onCancel={onCancel}
    onConfirm={onConfirm}
    title={title}
    customContent={<Content data-testid="discard-ai-summary-text">{subText}</Content>}
    ConfirmButton={Button}
    confirmButtonProps={{ disabled: isDiscarding }}
    cancelButtonText={<TranslatedText stringId="general.action.cancel" fallback="Cancel" />}
    confirmButtonText={confirmButtonText}
  />
);
