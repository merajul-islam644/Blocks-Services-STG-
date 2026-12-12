import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";

export function SearchBox({ ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="search-box">
      <Search size={15} />
      <input type="search" {...props} />
    </div>
  );
}
