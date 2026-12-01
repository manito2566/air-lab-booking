import { Suspense } from "react";
import { RoomAccessLogView } from "./RoomAccessLogView";

export default function RoomAccessLogPage(
  props: PageProps<"/access-log/room/[roomId]">,
) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <p className="text-sm text-muted">กำลังโหลด...</p>
        </div>
      }
    >
      {props.params.then(({ roomId }) => (
        <RoomAccessLogView roomId={roomId} />
      ))}
    </Suspense>
  );
}
