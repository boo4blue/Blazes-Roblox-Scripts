// Engine-independent math used by the TreeCore systems.
// Coordinate convention matches Unreal: X forward, Y right, Z up, units = centimetres.
#pragma once

#include <cmath>
#include <cstdint>

namespace TreeCore
{
constexpr float kPi = 3.14159265358979323846f;
constexpr float kTwoPi = 2.0f * kPi;
constexpr float kDegToRad = kPi / 180.0f;
constexpr float kRadToDeg = 180.0f / kPi;

inline float Clamp(float V, float Lo, float Hi) { return V < Lo ? Lo : (V > Hi ? Hi : V); }
inline float Clamp01(float V) { return Clamp(V, 0.0f, 1.0f); }
inline float Lerp(float A, float B, float T) { return A + (B - A) * T; }
inline float SmoothStep(float E0, float E1, float X)
{
	const float T = Clamp01((X - E0) / (E1 - E0));
	return T * T * (3.0f - 2.0f * T);
}
inline float Min(float A, float B) { return A < B ? A : B; }
inline float Max(float A, float B) { return A > B ? A : B; }

struct Vec2
{
	float X = 0.0f;
	float Y = 0.0f;

	Vec2() = default;
	Vec2(float InX, float InY) : X(InX), Y(InY) {}

	Vec2 operator+(const Vec2& O) const { return {X + O.X, Y + O.Y}; }
	Vec2 operator-(const Vec2& O) const { return {X - O.X, Y - O.Y}; }
	Vec2 operator*(float S) const { return {X * S, Y * S}; }
	float Length() const { return std::sqrt(X * X + Y * Y); }
	float LengthSquared() const { return X * X + Y * Y; }
};

struct Vec3
{
	float X = 0.0f;
	float Y = 0.0f;
	float Z = 0.0f;

	Vec3() = default;
	Vec3(float InX, float InY, float InZ) : X(InX), Y(InY), Z(InZ) {}

	Vec3 operator+(const Vec3& O) const { return {X + O.X, Y + O.Y, Z + O.Z}; }
	Vec3 operator-(const Vec3& O) const { return {X - O.X, Y - O.Y, Z - O.Z}; }
	Vec3 operator-() const { return {-X, -Y, -Z}; }
	Vec3 operator*(float S) const { return {X * S, Y * S, Z * S}; }
	Vec3 operator/(float S) const { return {X / S, Y / S, Z / S}; }
	Vec3& operator+=(const Vec3& O) { X += O.X; Y += O.Y; Z += O.Z; return *this; }

	float Length() const { return std::sqrt(X * X + Y * Y + Z * Z); }
	float LengthSquared() const { return X * X + Y * Y + Z * Z; }
	Vec3 Normalized() const
	{
		const float L = Length();
		return L > 1e-8f ? (*this) / L : Vec3(0.0f, 0.0f, 1.0f);
	}
};

inline Vec3 Mul(const Vec3& A, const Vec3& B) { return {A.X * B.X, A.Y * B.Y, A.Z * B.Z}; }
inline float Dot(const Vec3& A, const Vec3& B) { return A.X * B.X + A.Y * B.Y + A.Z * B.Z; }
inline Vec3 Cross(const Vec3& A, const Vec3& B)
{
	return {A.Y * B.Z - A.Z * B.Y, A.Z * B.X - A.X * B.Z, A.X * B.Y - A.Y * B.X};
}
inline Vec3 LerpV(const Vec3& A, const Vec3& B, float T) { return A + (B - A) * T; }

// Rotates around the Z (up) axis. Positive angle turns +X toward +Y (Unreal yaw convention).
inline Vec3 RotateZ(const Vec3& V, float Radians)
{
	const float C = std::cos(Radians);
	const float S = std::sin(Radians);
	return {V.X * C - V.Y * S, V.X * S + V.Y * C, V.Z};
}

// Rotates V around an arbitrary unit axis (Rodrigues).
inline Vec3 RotateAxis(const Vec3& V, const Vec3& Axis, float Radians)
{
	const float C = std::cos(Radians);
	const float S = std::sin(Radians);
	return V * C + Cross(Axis, V) * S + Axis * (Dot(Axis, V) * (1.0f - C));
}

// Any unit vector perpendicular to N.
inline Vec3 AnyPerpendicular(const Vec3& N)
{
	const Vec3 Ref = std::fabs(N.Z) < 0.9f ? Vec3(0.0f, 0.0f, 1.0f) : Vec3(1.0f, 0.0f, 0.0f);
	return Cross(N, Ref).Normalized();
}

struct Color
{
	float R = 1.0f;
	float G = 1.0f;
	float B = 1.0f;
	float A = 1.0f;

	Color() = default;
	Color(float InR, float InG, float InB, float InA = 1.0f) : R(InR), G(InG), B(InB), A(InA) {}

	Color operator*(float S) const { return {R * S, G * S, B * S, A}; }
};

inline Color LerpColor(const Color& A, const Color& B, float T)
{
	return {Lerp(A.R, B.R, T), Lerp(A.G, B.G, T), Lerp(A.B, B.B, T), Lerp(A.A, B.A, T)};
}
inline Color WithAlpha(const Color& C, float A) { return {C.R, C.G, C.B, A}; }

// Translation + yaw + non-uniform scale (applied scale -> yaw -> translate).
struct Transform
{
	Vec3 Translation;
	float YawRadians = 0.0f;
	Vec3 Scale = Vec3(1.0f, 1.0f, 1.0f);

	Vec3 ApplyPoint(const Vec3& P) const { return RotateZ(Mul(P, Scale), YawRadians) + Translation; }
	// Normals transform by inverse-transpose of the scale.
	Vec3 ApplyNormal(const Vec3& N) const
	{
		const Vec3 Inv(1.0f / Scale.X, 1.0f / Scale.Y, 1.0f / Scale.Z);
		return RotateZ(Mul(N, Inv), YawRadians).Normalized();
	}
};
} // namespace TreeCore
