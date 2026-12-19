import { type DragEvent, useState } from "react";

// Each dropped folder goes to `onFolder` as it is met; the files go to `onFiles` together after.
export function useFileDrop(onFiles: (files: File[]) => void, onFolder: (folder: File) => void) {
  const [dragging, setDragging] = useState(false);
  const handlers = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setDragging(false);
      const files: File[] = [];
      for (const item of event.dataTransfer.items) {
        const file = item.getAsFile();
        if (file === null) continue;
        if (item.webkitGetAsEntry()?.isDirectory) onFolder(file);
        else files.push(file);
      }
      onFiles(files);
    },
  };
  return { dragging, handlers };
}
