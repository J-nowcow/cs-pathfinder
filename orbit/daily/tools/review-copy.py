from pathlib import Path
import re

project = Path(__file__).resolve().parents[1]
hangul = re.compile(r"[가-힣]")
localized = re.compile(r"""'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|(?<=>)[^<>\n]+(?=<)""")

for name in ("src/review.js", "src/review-model.js", "inference.swift"):
    print("## " + name)
    for line in (project / name).read_text().splitlines():
        for fragment in localized.findall(line):
            fragment = fragment.strip().strip("'\"").strip()
            for label in re.findall(r'aria-label="([^"]+)"', fragment):
                if hangul.search(label):
                    print(label)
            fragment = re.sub(r'<[^<>]*>', ' ', fragment).strip()
            if hangul.search(fragment):
                print(fragment)
    print()

print("## 기존 화면에서 새로 붙인 링크")
print("AI와 설계 검토 →")
print("← AI 설계 검토로 돌아가기")
print("같은 입력으로 이 제안 비교")
print()
for name in ("사용법.md", "검증.md"):
    print((project / name).read_text())
