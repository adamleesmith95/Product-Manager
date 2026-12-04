import React, { useState, useEffect } from 'react';
import UploadPanel from '../components/UploadPanel';
import ValidationResultsPanel from '../components/ValidationResultsPanel';
import PreviewPanel from '../components/PreviewPanel';
import ConfirmationDialog from '../components/ConfirmationDialog';
import StagedBatchesPanel from '../components/StagedBatchesPanel';

export default function UploadToolImport() {
  const [stage, setStage] = useState<'upload' | 'validate' | 'preview' | 'staged'>('upload');
  const [currentDb, setCurrentDb] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [validationResults, setValidationResults] = useState<any | null>(null);
  const [previewData, setPreviewData] = useState<any[] | null>(null);
  const [typeBreakdown, setTypeBreakdown] = useState<Record<string, number> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfirmation, setShowConfirmation] = useState(false);

  // Fetch current database on mount
  useEffect(() => {
    fetch('/api/db-server')
      .then(r => r.json())
      .then(data => setCurrentDb(data.serverKey))
      .catch(err => console.error('Failed to fetch current DB:', err));
  }, []);

  /**
   * Handle file selection
   */
  const handleFileSelect = async (selectedFile: File) => {
    setFile(selectedFile);
    setError(null);
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await fetch('/api/upload-tool/import/validate', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Validation failed');
      }

      setValidationResults(data);

      if (data.valid) {
        setStage('validate');
      } else {
        setStage('validate');
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Upload failed';
      setError(errorMsg);
      console.error('[UploadToolImport] Error:', errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle proceeding from validation to preview
   */
  const handleProceedToPreview = async () => {
    if (!file) return;

    setError(null);
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload-tool/import/preview', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Preview failed');
      }

      setPreviewData(data.preview);
      setTypeBreakdown(data.typeBreakdown);
      setStage('preview');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Preview failed';
      setError(errorMsg);
      console.error('[UploadToolImport] Error:', errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle staging records
   */
  const handleStageRecords = () => {
    setShowConfirmation(true);
  };

  /**
   * Confirm and stage records
   */
  const handleConfirmStage = async () => {
    if (!file) {
      setShowConfirmation(false);
      return;
    }

    setShowConfirmation(false);
    setError(null);
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload-tool/import/stage', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Staging failed');
      }

      // Success - move to staged batches view
      setStage('staged');
      setFile(null);
      setValidationResults(null);
      setPreviewData(null);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Staging failed';
      setError(errorMsg);
      console.error('[UploadToolImport] Error:', errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle back navigation
   */
  const handleBack = () => {
    if (stage === 'validate') {
      setStage('upload');
      setFile(null);
      setValidationResults(null);
      setError(null);
    } else if (stage === 'preview') {
      setStage('validate');
      setPreviewData(null);
      setTypeBreakdown(null);
      setError(null);
    }
  };

  /**
   * Handle returning to upload from staged batches
   */
  const handleBackToUpload = () => {
    setStage('upload');
    setFile(null);
    setValidationResults(null);
    setPreviewData(null);
    setTypeBreakdown(null);
    setError(null);
  };

  return (
    <div className="h-full flex flex-col min-h-0 gap-6 p-6 overflow-y-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-blue-900">Upload Tool Import</h1>
        <p className="text-sm text-neutral-600 mt-1">
          Import product pricing data from Excel files
        </p>
      </div>

      {/* Current Database Display */}
      <div className="bg-blue-50 border border-blue-200 rounded px-4 py-3">
        <p className="text-sm text-blue-900">
          <strong>Current Database:</strong> {currentDb ? currentDb.charAt(0).toUpperCase() + currentDb.slice(1) : '...'} 
          <br/>
          <span className="text-xs text-blue-700 mt-1 block">
            All imports will be staged and approved for the "{currentDb}" database. Change the database selection in the bottom-left corner to import to a different environment.
          </span>
        </p>
      </div>

      {/* Error Display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded p-4">
          <p className="text-sm text-red-700">
            <strong>Error:</strong> {error}
          </p>
        </div>
      )}

      {/* Stage: Upload */}
      {stage === 'upload' && (
        <UploadPanel 
          onFileSelect={handleFileSelect} 
          isLoading={isLoading}
          currentDb={currentDb}
        />
      )}

      {/* Stage: Validation Results */}
      {stage === 'validate' && validationResults && (
        <ValidationResultsPanel
          validationResults={validationResults}
          onProceed={handleProceedToPreview}
          onBack={handleBack}
          isLoading={isLoading}
        />
      )}

      {/* Stage: Preview */}
      {stage === 'preview' && previewData && typeBreakdown && (
        <PreviewPanel
          previewData={previewData}
          typeBreakdown={typeBreakdown}
          onStage={handleStageRecords}
          onBack={handleBack}
          isLoading={isLoading}
        />
      )}

      {/* Stage: Staged Batches */}
      {stage === 'staged' && (
        <StagedBatchesPanel 
          onBackToUpload={handleBackToUpload}
        />
      )}

      {/* Confirmation Dialog */}
      {showConfirmation && typeBreakdown && (
        <ConfirmationDialog
          typeBreakdown={typeBreakdown}
          recordTotal={Object.values(typeBreakdown).reduce((a, b) => a + b, 0)}
          onConfirm={handleConfirmStage}
          onCancel={() => setShowConfirmation(false)}
          isLoading={isLoading}
        />
      )}
    </div>
  );
}
