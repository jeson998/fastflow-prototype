import { startWindowResizeDragging, type ResizeDirection } from "../bridge/tauri";

const RESIZE_HANDLES: readonly { direction: ResizeDirection; className: string }[] = [
  { direction: "North", className: "ff-rz-n" },
  { direction: "South", className: "ff-rz-s" },
  { direction: "East", className: "ff-rz-e" },
  { direction: "West", className: "ff-rz-w" },
  { direction: "NorthEast", className: "ff-rz-ne" },
  { direction: "NorthWest", className: "ff-rz-nw" },
  { direction: "SouthEast", className: "ff-rz-se" },
  { direction: "SouthWest", className: "ff-rz-sw" },
];

export function WindowResizeHandles() {
  return (
    <>
      {RESIZE_HANDLES.map((handle) => (
        <div
          key={handle.direction}
          className={`ff-resize-handle ${handle.className}`}
          aria-hidden="true"
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            startWindowResizeDragging(handle.direction);
          }}
        />
      ))}
    </>
  );
}
