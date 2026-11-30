import { Suspense } from "react";
import { RoomAccessLogView } from "./RoomAccessLogView";

export default function RoomAccessLogPage(
  props: PageProps<"/access-log/room/[roomId]">,
) {
  return (
    <Suspense
      fallback={
        <p className="p-6 text-sm text-gray-500">กำลังโหลด...</p>
      }
    >
      {props.params.then(({ roomId }) => (
        <RoomAccessLogView roomId={roomId} />
      ))}
    </Suspense>
  );
}
