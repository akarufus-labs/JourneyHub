import { createContext, useContext, useState, ReactNode } from 'react';

interface DragResult {
  source: { index: number };
  destination?: { index: number } | null;
}

interface DragDropContextType {
  draggingId: string | null;
  setDraggingId: (id: string | null) => void;
  dropTargetId: string | null;
  setDropTargetId: (id: string | null) => void;
  sourceIndex: number | null;
  setSourceIndex: (index: number | null) => void;
  destinationIndex: number | null;
  setDestinationIndex: (index: number | null) => void;
}

const DragDropContext = createContext<DragDropContextType | undefined>(undefined);

interface DragDropProviderProps {
  children: ReactNode;
  onDragEnd?: (result: DragResult) => void;
}

export function DragDropProvider({ children, onDragEnd }: DragDropProviderProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [sourceIndex, setSourceIndex] = useState<number | null>(null);
  const [destinationIndex, setDestinationIndex] = useState<number | null>(null);

  // Create a handler for when drag completes
  const handleDragEnd = () => {
    if (onDragEnd && sourceIndex !== null) {
      const result: DragResult = {
        source: { index: sourceIndex },
        destination: destinationIndex !== null ? { index: destinationIndex } : null
      };
      onDragEnd(result);
    }
    
    // Reset the state
    setDraggingId(null);
    setDropTargetId(null);
    setSourceIndex(null);
    setDestinationIndex(null);
  };

  return (
    <DragDropContext.Provider 
      value={{ 
        draggingId, 
        setDraggingId, 
        dropTargetId, 
        setDropTargetId,
        sourceIndex,
        setSourceIndex,
        destinationIndex,
        setDestinationIndex
      }}
    >
      <div onMouseUp={handleDragEnd} onTouchEnd={handleDragEnd}>
        {children}
      </div>
    </DragDropContext.Provider>
  );
}

export function useDragDrop() {
  const context = useContext(DragDropContext);
  if (context === undefined) {
    throw new Error('useDragDrop must be used within a DragDropProvider');
  }
  return context;
}

interface DraggableProps {
  id: string;
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  index?: number;
}

export function Draggable({ 
  id, 
  children, 
  className = '', 
  style = {},
  onDragStart,
  onDragEnd,
  index
}: DraggableProps) {
  const { setDraggingId, setSourceIndex } = useDragDrop();

  const handleDragStart = (e: React.DragEvent) => {
    // Set required data transfer for the drag operation
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
    
    // Make sure to set a ghost image - this is important for visual drag feedback
    const ghost = e.currentTarget.cloneNode(true) as HTMLElement;
    ghost.style.position = 'absolute';
    ghost.style.top = '-1000px';
    ghost.style.opacity = '0.8';
    ghost.style.pointerEvents = 'none';
    ghost.style.width = '150px';
    ghost.style.height = '50px';
    document.body.appendChild(ghost);
    
    // Set the drag image with proper positioning
    try {
      e.dataTransfer.setDragImage(ghost, 75, 25);
    } catch (error) {
      console.log('Custom drag image not supported, using default');
    }
    
    // Clean up the ghost element after a short delay
    setTimeout(() => {
      document.body.removeChild(ghost);
    }, 100);
    
    // Update dragging state
    setDraggingId(id);
    if (typeof index === 'number') {
      setSourceIndex(index);
    }
    if (onDragStart) onDragStart();
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    if (onDragEnd) onDragEnd();
  };

  return (
    <div
      draggable
      className={className}
      style={style}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      {children}
    </div>
  );
}

interface DroppableProps {
  id: string;
  children: ReactNode;
  className?: string;
  onDrop?: (draggedId: string) => void;
  onDragEnter?: () => void;
  onDragLeave?: () => void;
  acceptDrop?: (draggedId: string) => boolean;
  droppableId?: string;
}

export function Droppable({ 
  id, 
  children, 
  className = '', 
  onDrop,
  onDragEnter,
  onDragLeave,
  acceptDrop = () => true,
  droppableId
}: DroppableProps) {
  const { draggingId, setDropTargetId, setDestinationIndex } = useDragDrop();

  const handleDragOver = (e: React.DragEvent) => {
    // We need to explicitly preventDefault to allow dropping
    e.preventDefault();
    
    if (draggingId && acceptDrop(draggingId)) {
      e.dataTransfer.dropEffect = 'move';
      setDropTargetId(id);
    } else {
      e.dataTransfer.dropEffect = 'none';
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (draggingId && acceptDrop(draggingId)) {
      e.preventDefault();
      if (onDragEnter) {
        onDragEnter();
      }
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    setDropTargetId(null);
    if (onDragLeave) {
      onDragLeave();
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const draggedId = e.dataTransfer.getData('text/plain');
    if (acceptDrop(draggedId)) {
      if (onDrop) {
        onDrop(draggedId);
      }
    }
    setDropTargetId(null);
    if (onDragLeave) {
      onDragLeave();
    }
  };

  return (
    <div
      className={className}
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {children}
    </div>
  );
}
