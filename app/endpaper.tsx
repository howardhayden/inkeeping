import { memo, useId } from "react";

// The two leaves meet just left of the threshold. The blank margin above
// the cutout is transparent so it can recede into the source list.
export const Endpaper = memo(function Endpaper() {
  const id = useId();
  return <svg className="endpaper" viewBox="0 0 240 152" preserveAspectRatio="xMidYMax slice"
    aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + "leaf"}>
        <stop stopColor="#fffdf3" />
        <stop offset=".43" stopColor="#f9f8ed" />
        <stop offset=".49" stopColor="#dbdfd1" />
        <stop offset=".53" stopColor="#fffdf4" />
        <stop offset="1" stopColor="#f8f6e9" />
      </linearGradient>
      <linearGradient id={id + "light"} x1="0" y1="0" x2=".32" y2="1">
        <stop stopColor="#d5a25e" />
        <stop offset=".68" stopColor="#ffedba" />
        <stop offset="1" stopColor="#fffbea" />
      </linearGradient>
      <linearGradient id={id + "ink"} x1="0" y1="0" x2=".4" y2="1">
        <stop stopColor="#487065" />
        <stop offset="1" stopColor="#8a9d89" />
      </linearGradient>
    </defs>
    <path fill="#c8d3c7" d="M0 88Q47 85 110 106Q153 72 240 65V152H0Z" />
    <path fill="#f6f6ec" d="M0 82Q58 86 114 108Q160 72 240 55V152H0Z" />
    <path fill="#a1b19f" opacity=".62" d="M0 99Q58 91 116 110Q167 76 240 68V152H0Z" />
    <path fill={`url(#${id}leaf)`} d="M-1 91Q57 79 117 111Q169 74 241 60V153H-1Z" />
    <path fill="#bdc9b9" d="M121 111V74C121 27 177 23 177 65V96L159 113Z" />
    <path fill="#fffef6" d="M125 111V76C125 32 177 26 177 67V101L155 116Z" />
    <path fill={`url(#${id}ink)`} d="M129 111V77C129 36 176 32 176 69V104L150 116Z" />
    <path fill="#314e46" d="M134 110V81C134 48 170 42 170 75V107Z" />
    <path fill="#789080" d="M138 112V80Q139 62 154 59L147 102Z" />
    <path fill={`url(#${id}light)`} d="M144 109V82C144 60 166 57 166 81V105Z" />
    <path fill="#fff7d9" d="M160 67V104L157 105V67Z" />
    <path fill="#426356" d="M129 106L136 99V73L145 68V104Z" />
    <path fill="#e2cc92" d="M144 69L145 68V104L144 103ZM140 90L142 89V91H140Z" />
    <path fill="#667d6c" d="M128 104L178 100L183 105L119 112Z" />
    <path fill="#fff9e8" d="M128 105L178 101L183 105L114 114Z" />
    <path fill="#b4bdaa" d="M114 114L183 105V108L114 117ZM86 127L185 112V115L86 130ZM50 143L191 120V123Z" />
    <path fill="#f2d699" opacity=".66" d="M145 104L165 102L154 109L128 112ZM128 115L154 112L141 119L109 123ZM109 127L141 122L122 131L83 137ZM83 138L122 133L88 152H44Z" />
    <path fill="#eef0e3" d="M0 112Q52 104 111 126Q51 113 0 121ZM240 102Q175 114 132 152H240Z" />
    <path fill="none" stroke="#a8b6a5" strokeWidth=".55" d="M0 126Q42 116 92 129M240 110Q190 117 149 152" />
    <path fill="#c5cebf" d="M0 137Q33 127 77 135Q33 132 0 142ZM240 124Q196 132 166 152H240Z" />
    <g transform="translate(64 44) rotate(-12)">
      <path fill="#49675f" d="M-8 6L6 3L19 -4L11 5L2 8Z" />
      <path fill="#92a998" d="M1 5L6 -13L10 3Z" />
      <path fill="#fcfcf0" d="M5 5L-11 -12L-5 3Z" />
      <path fill="#668675" d="M5 5L-11 -12L2 -4Z" />
      <path fill="#b28750" d="M16 -1L22 0L18 -3Z" />
    </g>
    <path fill="none" stroke="#688575" strokeLinecap="round" strokeDasharray=".55 3.6" strokeWidth=".9"
      d="M22 74Q37 74 51 57" />
  </svg>;
});
