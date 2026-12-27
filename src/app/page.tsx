import Link from "next/link";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#141A16] text-[#F4E6CC] p-6">
      <div className="border-2 border-[#5A3D30] bg-[#1F2A22] px-8 py-6 text-center shadow-lg">
        <h1 className="text-2xl font-bold text-[#FFD166]">言灵之树 · VoxSpire</h1>
        <p className="mt-2 text-sm text-[#DFC9A4]">
          阶段 0 进行中：密林像素美术管线、样张与交互动效实验室
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href="/dev/style"
            className="border-2 border-[#FFD166] bg-[#3E2A20] px-4 py-2 text-sm text-[#FFF1B8] hover:bg-[#563A2B]"
          >
            打开 /dev/style 美术画廊
          </Link>
        </div>
      </div>
    </main>
  );
}
