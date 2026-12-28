import Foundation
import FoundationModels

func clarificationSchema(_ description: String) throws -> GenerationSchema {
    let answer = DynamicGenerationSchema.Property(
        name: "answer",
        description: description,
        schema: DynamicGenerationSchema(type: String.self)
    )
    return try GenerationSchema(
        root: DynamicGenerationSchema(name: "StudyReply", properties: [answer]), dependencies: []
    )
}

struct Prompt: Decodable {
    let directions: String
    let prompt: String
    let references: [String]
    let clarify: String?
    let answerMode: String?
}

@main
struct StarskeinAppleModel {
    static func main() async {
        guard SystemLanguageModel.default.isAvailable else { exit(2) }
        do {
            let input = FileHandle.standardInput.readDataToEndOfFile()
            guard input.count <= 18_000 else { exit(3) }
            let request = try JSONDecoder().decode(Prompt.self, from: input)
            var directions = request.directions
            if !request.references.isEmpty {
                directions += "\n\n질문과 관련된 사실만 아래 자료에서 참고하세요.\n"
                directions += request.references.joined(separator: "\n")
            }
            let session = LanguageModelSession(instructions: directions)
            if let reason = request.clarify {
                let clarification: String
                switch reason {
                case "acronym":
                    clarification = "약어를 어디서 봤는지 묻는 한국어 질문 한 문장."
                case "reference":
                    clarification = "정확한 자료를 확인할 수 있도록 기술을 어디서 봤는지 묻는 한국어 질문 한 문장. 회사 이름, 버전, 주소를 제시하지 않는다."
                default:
                    clarification = "이 대화에 앞선 정보가 없어서 다시 알려 달라고 묻는 한국어 질문 한 문장."
                }
                let stream = session.streamResponse(
                    to: request.prompt, schema: try clarificationSchema(clarification),
                    options: GenerationOptions(samplingMode: .greedy, maximumResponseTokens: 100)
                )
                for try await snapshot in stream {
                    if let answer = try? snapshot.content.value(String.self, forProperty: "answer"), !answer.isEmpty {
                        try send(["text": answer])
                    }
                }
            } else {
                let tokens = request.answerMode == "application" ? 690 : request.answerMode == "code" ? 620 : request.answerMode == "detailed" ? 540 : 360
                let stream = session.streamResponse(
                    to: request.prompt, options: GenerationOptions(samplingMode: .greedy, maximumResponseTokens: tokens)
                )
                for try await snapshot in stream where !snapshot.content.isEmpty {
                    try send(["text": snapshot.content])
                }
            }
            try send(["done": true])
        } catch {
            exit(4)
        }
    }

    static func send(_ message: [String: any Sendable]) throws {
        var data = try JSONSerialization.data(withJSONObject: message)
        data.append(10)
        try FileHandle.standardOutput.write(contentsOf: data)
    }
}
